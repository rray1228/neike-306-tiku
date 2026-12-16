import { explanationBlocks } from './explanation-blocks.js'
import { AdaptiveAnswerLayout, AdaptiveStudyGrid, BalancedAnswerChoices } from './AdaptiveStudyGrid.jsx'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MNEMONIC_SUBJECTS } from './mnemonic-search.js'
import './mnemonics.css'
import './supplement-tests.css'
import { questionBankUrl, scopeTestContent, studyViewUrl, testCollectionForSubject } from './supplement-tests.js'
import testCatalog from './data/supplement-tests-catalog.json'
import foundationMockExamCatalog from './data/foundation-mock-exam-catalog.json'
import { applyReviewedEvidence, lectureForStem } from './med-lecture-evidence.js'
import { organizePoliticsContent } from './politics-navigation.js'
import { migratePoliticsAnswers, sourceStemNumber } from './politics-answers.js'
import { migrateJoinedCaseAnswers, migrateHemolysisLabAnswers } from './joined-case-answers.js'
import { combineSharedClinicalCases, migrateSharedClinicalCases } from './shared-clinical-cases.js'
import { chapterLectureIds, organizeChapterPractice, originalQuestionsFirst } from './chapter-practice.js'
import { matchShortcut, optionShortcut, shortcutCharacter } from './keyboard-shortcuts.js'
import { fillNavigationTarget } from './fill-navigation.js'
import { EncouragementDialog, PracticeSettingsDialog, StudySiteNotice, usePracticeEncouragement, VisitorCount } from './StudySupport.jsx'
import { groupHasResponses } from './study-milestones.js'

const NumericMemory = lazy(() => import('./NumericMemory.jsx'))
const MnemonicLibrary = lazy(() => import('./MnemonicLibrary.jsx'))
const ALL_TEST_CATALOG = [...testCatalog, ...foundationMockExamCatalog]
const TEST_COLLECTIONS = Object.fromEntries([...new Set(ALL_TEST_CATALOG.map(paper => paper.subject))].map(subject => [subject, testCollectionForSubject(ALL_TEST_CATALOG, subject)]))
const TEST_SOURCE_CATEGORIES = new Map(ALL_TEST_CATALOG.flatMap(source => source.groupIds.map(id => [id, source.category])))
const XUECHENG_37_TITLE = '37不yy老师的学成选择题'
const STUDY_SITE_NOTICE_KEY = 'study-site-notice-2026-11-21-preexam-v1'
const XUECHENG_37_LOADERS = {
  med: () => import('./data/med-xuecheng-37-data.json'),
  pathology: () => import('./data/pathology-xuecheng-37-data.json'),
  physiology: () => import('./data/physiology-xuecheng-37-data.json'),
  biochemistry: () => import('./data/biochemistry-xuecheng-37-data.json'),
  surgery: () => import('./data/surgery-xuecheng-37-data.json'),
}
const FOUR_FOCUS = '四套卷重点'
const FOUR_FOCUS_LOADERS = {
  med: () => import('./data/med-four-focus-data.json'),
  pathology: () => import('./data/pathology-four-focus-data.json'),
  surgery: () => import('./data/surgery-four-focus-data.json'),
  physiology: () => import('./data/physiology-four-focus-data.json'),
  biochemistry: () => import('./data/biochemistry-four-focus-data.json'),
}
const EASY_REVIEW_LOADERS = {
  med: () => import('./data/med-easy-review-2027-data.json'),
  pathology: () => import('./data/pathology-easy-review-2027-data.json'),
  surgery: () => import('./data/surgery-easy-review-2027-data.json'),
  physiology: () => import('./data/physiology-easy-review-2027-data.json'),
  biochemistry: () => import('./data/biochemistry-easy-review-2027-data.json'),
}
const testSourceCategory = group => TEST_SOURCE_CATEGORIES.get(group.id) || (group.questionAuthor ? group.sourceLabel : '')

const SUBJECTS = {
  politics: {
    label: '政治',
    title: '政治 · 匹配与判断自测',
    subtitle: '技巧班作业、手册自测与专题练习',
    sectionLabel: '政治专题',
    defaultTopic: '马原',
    sourceName: '27腿姐《冲刺背诵手册》完整版.pdf',
  },
  med: {
    label: '内科',
    title: '内科-学成选择题byBi8bo&戒不掉甜食',
    subtitle: '306 临床医学综合能力（内科）',
    sectionLabel: '内科章节',
    defaultTopic: '呼吸',
    sourceName: '西综-学成选择题（内科汇总去胶带版）.pdf',
  },
  pathology: {
    label: '病理',
    title: '病理-学成选择题byBi8bo&戒不掉甜食',
    subtitle: '306 临床医学综合能力（病理学）',
    sectionLabel: '病理章节',
    defaultTopic: '消化系统',
    sourceName: '病理学西综-学成选择题（去胶带版）.pdf',
  },
  surgery: {
    label: '外科',
    title: '外科-学成选择题byBi8bo&戒不掉甜食',
    subtitle: '306 临床医学综合能力（外科学）',
    sectionLabel: '外科章节',
    defaultTopic: '颈部疾病',
    sourceName: '外科各论除骨科（去胶带版）.pdf',
  },
  physiology: {
    label: '生理',
    title: '生理-学成选择题（2027讲义校正版）',
    subtitle: '306 临床医学综合能力（生理学）',
    sectionLabel: '生理章节',
    defaultTopic: '绪论',
    sourceName: '天天学成选择题（生理学）.pdf',
  },
  biochemistry: {
    label: '生化',
    title: '生化-学成选择题（讲义校对版）',
    subtitle: '生物化学分章题库',
    sectionLabel: '生化知识目录',
    defaultTopic: '糖代谢',
    sourceName: '生化第一章学成选择题（修订扩充版）.docx',
  },
}

const EMPTY_CONTENT = {
  meta: { lectureCount: 0, sourceLabel: '', sourcePages: 0 },
  topics: ['全部'],
  groups: [{ id: 'loading', topic: '全部', kindLabel: '', options: [], stems: [], lectureIds: [] }],
  pages: [],
  lectures: [],
}

const loadJson = (loader) => loader().then((module) => module.default)

const appendSupplement = (content, supplement) => ({
  ...content,
  meta: {
    ...content.meta,
    groupCount: content.groups.length + supplement.groups.length,
    stemCount: [...content.groups, ...supplement.groups].reduce((count, group) => count + group.stems.length, 0),
    supplementCount: supplement.groups.length,
    lectureCount: unique([...(content.lectures || []).map(lecture => lecture.id), ...(supplement.lectures || []).map(lecture => lecture.id)]).length,
  },
  topics: unique([...(content.topics || []), ...(supplement.topics || [])]),
  groups: [...content.groups, ...supplement.groups],
  pages: [...content.pages, ...supplement.pages],
  lectures: [...(content.lectures || []), ...(supplement.lectures || []).filter(lecture => !(content.lectures || []).some(existing => existing.id === lecture.id))],
})

const CONTENT_LOADERS = {
  politics: async () => {
    // This loader runs in useEffect. Keep its PDF proof images out of the unused SSR bundle.
    if (import.meta.env.SSR) return EMPTY_CONTENT
    const [practice, matching, technique, bookCompletion, techniqueCompletion, dailySelftest] = await Promise.all([
      loadJson(() => import('./data/politics-data.json')),
      loadJson(() => import('./data/politics-selftest-data.json')),
      loadJson(() => import('./data/politics-technique-data.json')),
      loadJson(() => import('./data/politics-selftest-completion.json')),
      loadJson(() => import('./data/politics-technique-completion.json')),
      loadJson(() => import('./data/politics-daily-selftest-data.json')),
    ])
    return organizePoliticsContent(practice, matching, technique, bookCompletion, techniqueCompletion, dailySelftest)
  },
  med: async () => {
    const [content, homework, exam, practitioner, practitionerLower, foundationMockExam, reviewedEvidence, remainingEvidence] = await Promise.all([
      loadJson(() => import('./data/med-data.json')),
      loadJson(() => import('./data/med-teacher-supplement.json')),
      loadJson(() => import('./data/med-stage-exam-data.json')),
      loadJson(() => import('./data/med-practitioner-upper-data.json')),
      loadJson(() => import('./data/med-practitioner-lower-data.json')),
      loadJson(() => import('./data/med-foundation-mock-exam-data.json')),
      loadJson(() => import('./data/med-reviewed-lecture-evidence.json')),
      loadJson(() => import('./data/med-remaining-reviewed-lecture-evidence.json')),
    ])
    return applyReviewedEvidence(appendSupplement(content, {
      groups: [...homework.groups, ...exam.groups, ...practitioner.groups, ...practitionerLower.groups, ...foundationMockExam.groups],
      pages: [...homework.pages, ...exam.pages, ...practitioner.pages, ...practitionerLower.pages, ...foundationMockExam.pages],
      topics: foundationMockExam.topics,
      lectures: foundationMockExam.lectures,
    }), reviewedEvidence, remainingEvidence)
  },
  pathology: async () => {
    const [content, homework, exam, foundationMockExam, reviewedEvidence] = await Promise.all([
      loadJson(() => import('./data/pathology-data.json')),
      loadJson(() => import('./data/pathology-teacher-supplement.json')),
      loadJson(() => import('./data/pathology-stage-exam-data.json')),
      loadJson(() => import('./data/pathology-foundation-mock-exam-data.json')),
      loadJson(() => import('./data/pathology-reviewed-lecture-evidence.json')),
    ])
    return applyReviewedEvidence(appendSupplement({
      ...content,
      topics: unique([...content.topics.filter((topic) => topic !== '综合'), ...exam.topics, '综合']),
    }, {
      groups: [...homework.groups, ...exam.groups, ...foundationMockExam.groups],
      pages: [...homework.pages, ...exam.pages, ...foundationMockExam.pages],
      topics: foundationMockExam.topics,
      lectures: foundationMockExam.lectures,
    }), reviewedEvidence)
  },
  physiology: async () => {
    const [content, supplement, exam, endocrineSummary, foundationMockExam, reviewedEvidence] = await Promise.all([
      loadJson(() => import('./data/physiology-data.json')),
      loadJson(() => import('./data/physiology-teacher-supplement.json')),
      loadJson(() => import('./data/physiology-stage-exam-data.json')),
      loadJson(() => import('./data/physiology-endocrine-summary-data.json')),
      loadJson(() => import('./data/physiology-foundation-mock-exam-data.json')),
      loadJson(() => import('./data/physiology-reviewed-lecture-evidence.json')),
    ])
    return applyReviewedEvidence(appendSupplement(content, {
      groups: [...supplement.groups, ...exam.groups, ...endocrineSummary.groups, ...foundationMockExam.groups],
      pages: [...supplement.pages, ...exam.pages, ...endocrineSummary.pages, ...foundationMockExam.pages],
      topics: foundationMockExam.topics,
      lectures: foundationMockExam.lectures,
    }), reviewedEvidence)
  },
  surgery: async () => {
    const [surgeryContent, surgeryFractureContent, surgeryDeformityContent, surgeryChronicInjuryContent, surgeryOrthoMixedContent, surgeryOrthoInfectionContent, surgeryNonpurulentArthritisContent, surgeryBoneTumorContent, surgeryTrunkSpineContent, surgeryDegenerativeSpineContent, surgeryLimbFractureContent, surgeryGeneralContent, surgeryGeneralCoreContent, surgeryGeneralLateContent, surgeryTeacherContent, surgeryExamContent, surgeryPractitionerContent, surgeryPractitionerLowerContent, foundationMockExam, updatedEvidence] = await Promise.all([
      loadJson(() => import('./data/surgery-data.json')),
      loadJson(() => import('./data/surgery-fracture-data.json')),
      loadJson(() => import('./data/surgery-deformity-data.json')),
      loadJson(() => import('./data/surgery-chronic-injury-data.json')),
      loadJson(() => import('./data/surgery-ortho-mixed-data.json')),
      loadJson(() => import('./data/surgery-ortho-infection-data.json')),
      loadJson(() => import('./data/surgery-nonpurulent-arthritis-data.json')),
      loadJson(() => import('./data/surgery-bone-tumor-data.json')),
      loadJson(() => import('./data/surgery-trunk-spine-data.json')),
      loadJson(() => import('./data/surgery-degenerative-spine-data.json')),
      loadJson(() => import('./data/surgery-limb-fracture-data.json')),
      loadJson(() => import('./data/surgery-general-data.json')),
      import('./data/surgery-general-core-data.js').then((module) => module.default),
      import('./data/surgery-general-late-data.js'),
      loadJson(() => import('./data/surgery-teacher-supplement.json')),
      loadJson(() => import('./data/surgery-stage-exam-data.json')),
      loadJson(() => import('./data/surgery-practitioner-upper-data.json')),
      loadJson(() => import('./data/surgery-practitioner-lower-data.json')),
      loadJson(() => import('./data/surgery-foundation-mock-exam-data.json')),
      loadJson(() => import('./data/surgery-updated-lecture-evidence.json')),
    ])
    return applyReviewedEvidence(appendSupplement({
      ...surgeryContent,
      meta: { ...surgeryContent.meta, lectureCount: surgeryContent.meta.lectureCount + surgeryTeacherContent.lectures.length + surgeryExamContent.lectures.length + surgeryPractitionerContent.lectures.length },
      lectures: [...surgeryContent.lectures, ...surgeryTeacherContent.lectures, ...surgeryExamContent.lectures, ...surgeryPractitionerContent.lectures, ...surgeryPractitionerLowerContent.lectures],
      topics: [...surgeryContent.topics.filter((topic) => topic !== '综合'), '骨科', '外科总论', '综合'],
      groups: [...surgeryContent.groups, ...surgeryFractureContent.groups, ...surgeryDeformityContent.groups, ...surgeryChronicInjuryContent.groups, ...surgeryOrthoMixedContent.groups, ...surgeryOrthoInfectionContent.groups, ...surgeryNonpurulentArthritisContent.groups, ...surgeryBoneTumorContent.groups, ...surgeryTrunkSpineContent.groups, ...surgeryDegenerativeSpineContent.groups, ...surgeryLimbFractureContent.groups, ...surgeryGeneralCoreContent.groups, ...surgeryGeneralLateContent.surgeryGeneralInfectionGroups, ...surgeryGeneralContent.groups, ...surgeryGeneralLateContent.surgeryGeneralLaterGroups],
    }, {
      groups: [...surgeryTeacherContent.groups, ...surgeryExamContent.groups, ...surgeryPractitionerContent.groups, ...surgeryPractitionerLowerContent.groups, ...foundationMockExam.groups],
      pages: [...surgeryTeacherContent.pages, ...surgeryExamContent.pages, ...surgeryPractitionerContent.pages, ...surgeryPractitionerLowerContent.pages, ...foundationMockExam.pages],
      topics: foundationMockExam.topics,
      lectures: foundationMockExam.lectures,
    }), updatedEvidence)
  },
  biochemistry: async () => {
    const [biochemistryContent, biochemistryLecture2Content, biochemistryLecture3Content, biochemistryLecture4Content, biochemistryLecture5Content, biochemistryLecture6Content, biochemistryLecture7Content, biochemistryLecture8Content, biochemistryLecture9Content, biochemistryLecture10Content, biochemistryLecture11Content, biochemistryLecture12Content, biochemistryLecture13Content, biochemistryLecture14Content, biochemistryLecture15Content, biochemistryLecture16Content, biochemistryLecture17Content, biochemistryLecture18Content, biochemistryLecture19Content, biochemistryLecture20Content, biochemistryTeacherContent, biochemistryExamContent, foundationMockExam, metabolismSites, reviewedEvidence] = await Promise.all([
      loadJson(() => import('./data/biochemistry-data.json')),
      loadJson(() => import('./data/biochemistry-lecture2-data.json')),
      loadJson(() => import('./data/biochemistry-lecture3-data.json')),
      loadJson(() => import('./data/biochemistry-lecture4-data.json')),
      loadJson(() => import('./data/biochemistry-lecture5-data.json')),
      loadJson(() => import('./data/biochemistry-lecture6-data.json')),
      loadJson(() => import('./data/biochemistry-lecture7-data.json')),
      loadJson(() => import('./data/biochemistry-lecture8-data.json')),
      loadJson(() => import('./data/biochemistry-lecture9-data.json')),
      loadJson(() => import('./data/biochemistry-lecture10-data.json')),
      loadJson(() => import('./data/biochemistry-lecture11-data.json')),
      loadJson(() => import('./data/biochemistry-lecture12-data.json')),
      loadJson(() => import('./data/biochemistry-lecture13-data.json')),
      loadJson(() => import('./data/biochemistry-lecture14-data.json')),
      loadJson(() => import('./data/biochemistry-lecture15-data.json')),
      loadJson(() => import('./data/biochemistry-lecture16-data.json')),
      loadJson(() => import('./data/biochemistry-lecture17-data.json')),
      loadJson(() => import('./data/biochemistry-lecture18-data.json')),
      loadJson(() => import('./data/biochemistry-lecture19-data.json')),
      loadJson(() => import('./data/biochemistry-lecture20-data.json')),
      loadJson(() => import('./data/biochemistry-teacher-supplement.json')),
      loadJson(() => import('./data/biochemistry-stage-exam-data.json')),
      loadJson(() => import('./data/biochemistry-foundation-mock-exam-data.json')),
      loadJson(() => import('./data/biochemistry-metabolism-sites-data.json')),
      loadJson(() => import('./data/biochemistry-reviewed-lecture-evidence.json')),
    ])
    const allContents = [biochemistryContent, biochemistryLecture2Content, biochemistryLecture3Content, biochemistryLecture4Content, biochemistryLecture5Content, biochemistryLecture6Content, biochemistryLecture7Content, biochemistryLecture8Content, biochemistryLecture9Content, biochemistryLecture10Content, biochemistryLecture11Content, biochemistryLecture12Content, biochemistryLecture13Content, biochemistryLecture14Content, biochemistryLecture15Content, biochemistryLecture16Content, biochemistryLecture17Content, biochemistryLecture18Content, biochemistryLecture19Content, biochemistryLecture20Content]
    const groups = [...allContents.flatMap((content) => content.groups), ...metabolismSites].map((group) => ({
      ...group,
      topic: biochemistryParentForTopic(group.topic) || group.topic,
    }))
    return applyReviewedEvidence(appendSupplement({
      ...biochemistryContent,
      meta: {
        ...biochemistryContent.meta,
        title: '生物化学题库',
        lectureCollectionTitle: reviewedEvidence.sourceFile.replace(/\.pdf$/i, ''),
        lectureCount: 20,
        groupCount: groups.length,
        stemCount: groups.reduce((sum, group) => sum + group.stems.length, 0),
        answerNote: `已收录第01～20讲题组、分章课后巩固及阶段考试；${biochemistryExamContent.meta.answerNote}`,
      },
      topics: ['糖代谢', '生物氧化', '脂代谢', '氨基酸与蛋白质', '核苷酸代谢', '胆色素代谢与生物转化', '酶', '维生素', '小基因', '核酸'],
      groups,
      pages: allContents.flatMap((content) => content.pages),
      lectures: allContents.flatMap((content) => content.lectures),
    }, {
      groups: [...biochemistryTeacherContent.groups, ...biochemistryExamContent.groups, ...foundationMockExam.groups],
      pages: [...biochemistryTeacherContent.pages, ...biochemistryExamContent.pages, ...foundationMockExam.pages],
      topics: foundationMockExam.topics,
      lectures: foundationMockExam.lectures,
    }), reviewedEvidence)
  },
}

// Each subject fetches its sprint-paper questions alongside the existing bank.
const SPRINT_LOADERS = {
  med: () => import('./data/med-sprint-exam-data.json'),
  pathology: () => import('./data/pathology-sprint-exam-data.json'),
  physiology: () => import('./data/physiology-sprint-exam-data.json'),
  surgery: () => import('./data/surgery-sprint-exam-data.json'),
  biochemistry: () => import('./data/biochemistry-sprint-exam-data.json'),
}
for (const [subject, loadSprint] of Object.entries(SPRINT_LOADERS)) {
  const loadExisting = CONTENT_LOADERS[subject]
  CONTENT_LOADERS[subject] = async () => {
    const [content, sprint] = await Promise.all([loadExisting(), loadJson(loadSprint)])
    return {
      ...appendSupplement(content, sprint),
      topics: unique([...content.topics, ...sprint.topics]),
      lectures: [...content.lectures, ...sprint.lectures],
    }
  }
}

const TOPIC_ICONS = {
  [FOUR_FOCUS]: 'book',
  医学人文: 'book',
  呼吸: 'lungs',
  消化: 'stomach',
  肾脏: 'kidney',
  循环: 'heart',
  血液: 'drop',
  内分泌: 'spark',
  风湿: 'joint',
  中毒: 'skull',
  综合: 'grid',
  消化系统: 'stomach',
  心血管系统: 'heart',
  呼吸系统: 'lungs',
  内分泌系统: 'spark',
  免疫性疾病: 'joint',
  生殖系统: 'grid',
  乳腺疾病: 'grid',
  传染病: 'alert',
  损伤与修复: 'plus',
  局部血液循环障碍: 'drop',
  炎症: 'alert',
  肿瘤: 'grid',
  颈部疾病: 'spark',
  乳房疾病: 'grid',
  胸部疾病: 'lungs',
  胃十二指肠疾病: 'stomach',
  腹部损伤与感染: 'alert',
  小肠与阑尾疾病: 'stomach',
  结直肠与肛管疾病: 'stomach',
  腹外疝: 'grid',
  肝胆胰疾病: 'stomach',
  周围血管疾病: 'drop',
  泌尿外科: 'kidney',
  骨科: 'joint',
  外科总论: 'grid',
  绪论: 'book',
  细胞基本功能: 'spark',
  循环系统: 'heart',
  泌尿系统: 'kidney',
  感觉系统: 'eye',
  中枢神经系统: 'grid',
  '糖无氧氧化与糖有氧氧化': 'spark',
  '红细胞代谢与高能化合物': 'grid',
  '磷酸戊糖途径': 'spark',
  '糖原合成与分解': 'grid',
  '糖异生': 'stomach',
  '糖代谢关键酶与中间物': 'book',
  '胞浆还原当量穿梭与 ATP': 'spark',
  '呼吸链组成与 P/O 比值': 'grid',
  '氧化磷酸化调节与抑制': 'alert',
  糖代谢: 'stomach',
  生物氧化: 'spark',
  脂代谢: 'drop',
  氨基酸与蛋白质: 'book',
  核苷酸代谢: 'book',
  胆色素代谢与生物转化: 'book',
  酶: 'spark',
  维生素: 'spark',
  小基因: 'grid',
  核酸: 'book',
}

const BIOCHEMISTRY_DIRECTORY = {
  糖代谢: [
    '糖无氧氧化与糖有氧氧化',
    '红细胞代谢与高能化合物',
    '磷酸戊糖途径',
    '糖原合成与分解',
    '糖异生',
    '糖代谢关键酶与中间物',
  ],
  生物氧化: [
    '胞浆还原当量穿梭与 ATP',
    '呼吸链组成与 P/O 比值',
    '氧化磷酸化调节与抑制',
  ],
}

const MED_LECTURE_TOPIC_RANGES = {
  呼吸: [1, 13],
  消化: [14, 23],
  肾脏: [24, 27],
  血液: [28, 35],
  内分泌: [36, 42],
  风湿: [43, 47],
  中毒: [48, 48],
  循环: [49, 57],
}

const MED_CHAPTER_OVERRIDES = {
  // 消化系统题组的原始 lectureIds 有多处把 14–19 整段讲义混在一起，
  // 这里按疾病讲义重新归类，避免肝脏题目出现在肠道章节下。
  'p20-g1': ['lecture-14'],
  'p20-g2': ['lecture-14'],
  'p21-g1': ['lecture-14'],
  'p21-g2': ['lecture-14'],
  'p21-g3': ['lecture-14'],
  'p22-g1': ['lecture-15'],
  'p22-g2': ['lecture-15', 'lecture-16'],
  'p23-g1': ['lecture-16'],
  'p23-g2': ['lecture-16'],
  'p23-g3': ['lecture-16'],
  'p24-g1': ['lecture-16'],
  'p24-g2': ['lecture-16'],
  'p25-g1': ['lecture-16'],
  'p25-g2': ['lecture-16'],
  'p25-g3': ['lecture-16'],
  'p26-g1': ['lecture-16'],
  'p27-g1': ['lecture-18'],
  'p27-g2': ['lecture-18'],
  'p28-g1': ['lecture-18'],
  'p28-g2': ['lecture-18'],
  'p28-g3': ['lecture-18'],
  'p29-g1': ['lecture-17', 'lecture-18'],
  'p29-g2': ['lecture-18'],
  'p30-g1': ['lecture-19'],
  'p30-g2': ['lecture-20'],
  'p31-g1': ['lecture-20'],
  'p31-g2': ['lecture-21'],
  'p31-g3': ['lecture-21'],
  'p31-g4': ['lecture-21'],
  'p32-g1': ['lecture-21'],
  'p32-g1b': ['lecture-22'],
  'p32-g1c': ['lecture-22'],
  'p32-g2': ['lecture-22'],
  'p32-g3': ['lecture-22'],
  'p33-g1': ['lecture-22'],
  'p33-g2': ['lecture-17', 'lecture-22'],
  'p33-g3': ['lecture-22'],
  'p34-g1': ['lecture-23'],
  'p34-g2': ['lecture-23'],
  'p34-g3': ['lecture-23'],
  'p36-g1': ['lecture-25'],
  'p36-g2': ['lecture-25'],
  'p36-g3': ['lecture-26'],
  'p42-g1': ['lecture-28'],
  'p42-g2': ['lecture-28'],
  'p42-g3': ['lecture-28'],
  'p43-g1': ['lecture-28'],
  'p45-g1': ['lecture-30'],
  'p45-g2': ['lecture-30'],
  'p45-g3': ['lecture-30'],
  'p45-g4': ['lecture-30'],
  'p47-g1': ['lecture-31'],
  'p47-g2': ['lecture-31'],
  'p50-g1': ['lecture-34'],
  'p54-g1': ['lecture-34'],
  'p54-g2': ['lecture-34'],
  'p56-g1': ['lecture-35'],
  'p57-g1': ['lecture-35'],
  'p59-g1': ['lecture-35'],
  'p60-g1': ['lecture-35'],
  'p71-g1': ['lecture-47'],
  'p71-g2': ['lecture-47'],
}

const CORRECTIONS = {
  'p02-g1:12': {
    title: '讲义校对 · 规范化识别',
    body: 'COPD 在长效支气管扩张剂基础上加用 ICS 的指征，讲义列为：急性加重住院史、每年 ≥2 次中度急性加重、血嗜酸性粒细胞 ≥300/μl、哮喘史或伴哮喘特征。原图中的 “1” 按选项序号应规范为 “I”。',
  },
  'p03-g1:0': {
    title: '讲义校对 · AECOPD 分级',
    body: '原图 OCR 将罗马数字和答案泡连在一起，已按页面视觉内容恢复为 I 级 = A、C、D；II 级 = B、D、E；III 级 = B、E、F。',
  },
  'p81-g2:2': {
    title: '讲义校对 · S1强弱不等',
    body: '原题页第3小题答案为 A、C、I、M。原数据误将 I（二度Ⅰ型房室阻滞）录成 L（心肌炎）；讲义指出，二度Ⅰ型房室阻滞因 PR 间期进行性延长直至 QRS 波脱落，会出现 S1 强度逐渐减弱和心搏脱落。',
  },
  'p81-g1:3': {
    title: '原题页校对 · S4选项',
    body: 'H 选项原先被误录成“冠心病”，原题页和心音讲义的正确内容是“S4为病理性心音；房颤听不到S4”，因此 S4 的答案 D、H 才能与选项对应。',
  },
  'p08-g4:1': {
    title: '原题页校对 · 小叶性肺炎好发部位',
    body: 'D 选项原先误写为“双肺中叶和背侧”；原题页及肺炎讲义为“双肺下叶和背侧”。小叶性肺炎对应 D，答案字母不变。',
  },
  'p09-g4:0': {
    title: '原题页校对 · 异烟肼选项与答案',
    body: '异烟肼原数据误加 H（高尿酸），原题页答案为 A、B、G；高尿酸是吡嗪酰胺的相关不良反应。B 选项中的“在于酸性病灶”也已按原题页和讲义修正为“在干酪性病灶”。',
  },
  'p09-g4:1': {
    title: '原题页校对 · 药物题干标识',
    body: '已将 G 选项按肺结核讲义修正为“杀死细胞内外TB”；同时去除“利福平R”和“乙胺丁醇E”中误粘入的字母标识，规范为“利福霉素类（如利福平和利福喷丁）”和“乙胺丁醇”；答案分别仍为 EGJ、FK。',
  },
  'p11-g1:1': {
    title: '原题页校对 · 哮喘控制药物选项',
    body: '原题页为“抗IL-4R抗体/抗TSLP抗体”。已修正 OCR 将大写 I 识别为数字 1、并将两个药物选项粘连的问题；同时恢复 A～M 的正常排列。',
  },
  'p13-g1:0': {
    title: '原题页校对 · 杵状指与 5-HT',
    body: '肺癌胸外表现的第一题为“可有杵状指”，原 OCR 漏掉“杵”；原题右侧另有“5-HT”题干，已恢复完整文字。',
  },
  'p14-g1:0': {
    title: '原题页校对 · 肺癌 TNM 分期',
    body: '原题是 10 个独立的 B 型题题干：T1、T2、T3、T4、N0、N1、N2、N3、M0 和远处转移（M1）。原数据曾把 T/N/M 与答案字母粘成 5 行，现已按原题逐行拆开，答案分别为 D、A、F、G、B、H、C、J、K、EIL。',
  },
  'p16-g1:0': {
    title: '讲义校对 · 胸水细胞计数单位',
    body: 'N 选项按原题和胸膜疾病讲义规范为“细胞计数多<100×10^6/L”，已修复 OCR 的度数符号乱码。',
  },
  'p16-g2:0': {
    title: '原题页校对 · 膈神经',
    body: 'C 选项为“膈神经麻痹”，原 OCR 将“膈”误识别为“隔”，已修正。',
  },
  'p20-g1:0': {
    title: '章节归类校对 · 胃食管反流病',
    body: '第 20 页两个题组实际属于消化系统胃食管反流病，已从呼吸系统移入消化系统，并关联胃食管反流病讲义。',
  },
  'p85-g1:1': {
    title: '讲义校对 · 二尖瓣关闭不全',
    body: '原题答案为 ABDFJLNSUaegikmqrv①；l 是二尖瓣脱垂的收缩中晚期喀喇音，不属于二尖瓣关闭不全本题答案，已删除误加的 l。',
  },
  'p85-g1:0': {
    title: '原题页校对 · 瓣膜病选项文字',
    body: '已按第85页原题和瓣膜病讲义逐项核对：a、b 修正为“有相对性二尖瓣狭窄”“有相对性主动脉瓣狭窄”（原题简称“相对性二狭”“相对性主狭”）；同时恢复 L 项“左室：慢性后期离心性肥厚；急性早期正常或轻度扩大”和 x 项“成人：置换术，若老龄重度不耐受TAVR”的原题标点与限定词。',
  },
  'p87-g3:0': {
    title: '原题页校对 · 稳定型心绞痛选项',
    body: 'D 选项原先误录为“明显诱因脑痛”，原题和冠心病讲义均为“明显诱因胸痛，多持续3～5分钟”，已修正。',
  },
  'p88-g1:0': {
    title: '原题页校对 · NSTEMI 与 STEMI 选项',
    body: '已逐项对照第88页原题和冠心病讲义：本题组选项为 A～L；原先误把下一组心肌坏死标志物题的 M“最有价值”合并进来，现已删除。NSTEMI 对应 BDEGIL，STEMI 对应 ACFHJK。',
  },
  'p11-g2:3': {
    title: '讲义校对 · 首选药物',
    body: '支气管哮喘长期控制炎症的首选是吸入型糖皮质激素（ICS）；急性发作的迅速缓解首选 SABA。这里保留原题的药物共用选项组，不改成普通单选题。',
  },
  'p79-g1:8': {
    title: '讲义校对 · 高血压急症',
    body: '高血压急症降压节奏：1 小时内降幅不超过 25%，2–6 小时降至约 160/100 mmHg，24–48 小时逐步降至正常；不应一次性快速降到正常。',
  },
  'p80-g3:0': {
    title: '讲义校对 · 冠心病适用证',
    body: '原题选项 P 与 X 均写作“冠心病”，属于重复选项；已删除 P、保留 X，并同步重排相关答案。结合讲义，冠心病仍属于 ACEI/ARB/ARNI 的适用场景，第1题答案为 C、D、H、V、W、X。',
  },
  'p92-g1:2': {
    title: '讲义校对 · β-R拮抗剂禁忌证',
    body: 'β-R 拮抗剂禁忌证应为二度Ⅱ型和三度房室传导阻滞，已将 K 选项中的“二度Ⅰ型”改正为“二度Ⅱ型”。同时按原题页恢复 e=收缩压<90、f=房颤、h=急性右室梗死，血管扩张剂不用的答案为 X、e、h。',
  },
  'p81-g2:1': {
    title: '讲义校对 · S1减弱',
    body: '依据讲义，S1 减弱还包括心肌病（J）；规范答案为 B、D、E、G、H、J、L、N。',
  },
  'p83-g3:0': {
    title: '讲义校对 · 左室增大',
    body: '左室增大时心尖搏动多向左下移位，已将 H 选项中的“右下”改正为“左下”。',
  },
  'p83-g4:1': {
    title: '讲义校对 · 水冲脉',
    body: '水冲脉的特征是脉搏骤起骤落，原题 F 选项已按讲义修正，常见相关疾病为甲亢和慢性主动脉瓣关闭不全，规范答案为 F、H、N。',
  },
  'p83-g4:2': {
    title: '讲义校对 · 交替脉',
    body: '交替脉的核心表现是脉搏强弱交替（J），常见于左心衰（L），规范答案为 J、L。',
  },
  'p85-g1:1': {
    title: '讲义校对 · 二尖瓣关闭不全',
    body: '二尖瓣关闭不全还可见心尖收缩中晚期喀喇音（l，常提示二尖瓣脱垂），已补入答案；主动脉瓣狭窄相关 y 选项也已按讲义规范为“儿童青少年非钙化性：分离术”。',
  },
  'p82-g3:0': {
    title: '原题页校对 · 心脏杂音听诊部位',
    body: '第26组原题选项池应为各瓣膜及听诊区：A 肺动脉瓣、B 主动脉瓣第二听诊区、C 三尖瓣、D 二尖瓣、E 室间隔、F 主动脉瓣第一听诊区、G 心脏裸区，已整体恢复。',
  },
  'p82-g4:0': {
    title: '原题页校对 · 瓣膜杂音形态',
    body: '第27组 A 选项应为“一贯型”，与二尖瓣关闭不全的收缩期杂音对应；其余时相和形态选项已按原题页核对。',
  },
  'p30-g1:13': {
    title: '原题页勘误 · 短期用药',
    body: '第14题原题页答案印作 AT，但该题选项池仅有 A-Q，且讲义明确记载“利福昔明（短期用）”。因此规范答案为 A（利福昔明），不补入不存在的 T。',
  },
}

function Icon({ name, size = 20, stroke = 'currentColor' }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
  const paths = {
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v16H6.5A2.5 2.5 0 0 0 4 21.5z" /><path d="M4 5.5v16M8 7h7M8 11h7" /></>,
    search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></>,
    sliders: <><path d="M4 6h16M4 12h16M4 18h16" /><circle cx="9" cy="6" r="2" fill="white" /><circle cx="15" cy="12" r="2" fill="white" /><circle cx="11" cy="18" r="2" fill="white" /></>,
    settings: <><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" /><circle cx="12" cy="12" r="4" /></>,
    arrow: <><path d="M5 12h13" /><path d="m13 6 6 6-6 6" /></>,
    chevron: <path d="m7 9 5 5 5-5" />,
    chevronUp: <path d="m7 15 5-5 5 5" />,
    left: <><path d="M19 12H5" /><path d="m11 18-6-6 6-6" /></>,
    right: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
    bookmark: <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-3.5L6 21z" />,
    bookmarkFill: <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-3.5L6 21z" fill="currentColor" />,
    note: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
    file: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v5h4M8 12h8M8 16h6" /></>,
    eye: <><path d="M2.5 12s3.5-5 9.5-5 9.5 5 9.5 5-3.5 5-9.5 5-9.5-5-9.5-5z" /><circle cx="12" cy="12" r="2.2" /></>,
    check: <path d="m5 12 4.2 4.2L19 6.5" />,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    lungs: <><path d="M12 5v14M12 10c-2.5-3.8-4.3-5.3-5.5-5.3C5.2 4.7 4 8 4 12.5 4 16 6 18 9 18c1.8 0 3-1.4 3-3.2M12 10c2.5-3.8 4.3-5.3 5.5-5.3C18.8 4.7 20 8 20 12.5 20 16 18 18 15 18c-1.8 0-3-1.4-3-3.2" /></>,
    stomach: <><path d="M8 4c0 3 1 4.5 3.5 5.5 2.5 1 4.5 2.8 4.5 5.5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8c0-2.5 1.5-4 4-4z" /><path d="M8 4c1 2.5 2.5 3 4 3M16 13c2.5 0 3.5-1 4-3" /></>,
    kidney: <><path d="M9 4C5 3.7 3 7 3 11c0 4 2.2 7 5.3 7 2.2 0 3.7-1.6 3.7-4V8.5C12 5.7 10.8 4 9 4Z" /><path d="M15 4c4-.3 6 3 6 7 0 4-2.2 7-5.3 7-2.2 0-3.7-1.6-3.7-4V8.5C12 5.7 13.2 4 15 4Z" /><path d="M9 14c.5-1 1.3-1.5 3-1.5M15 14c-.5-1-1.3-1.5-3-1.5" /></>,
    heart: <><path d="M20.8 8.8c0 5-8.8 10.2-8.8 10.2S3.2 13.8 3.2 8.8A4.8 4.8 0 0 1 12 6a4.8 4.8 0 0 1 8.8 2.8Z" /><path d="M5 11h3l1.2-2.2 2.1 5 1.4-2.8H19" /></>,
    drop: <><path d="M12 3.5s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11Z" /><path d="M9 16.5a3.5 3.5 0 0 0 3 1.5" /></>,
    spark: <><path d="m12 3 1.6 5.4L19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6z" /><path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7z" /></>,
    joint: <><circle cx="8" cy="8" r="3" /><circle cx="16" cy="16" r="3" /><path d="m10 10 4 4M5 12l3-1M19 12l-3 1" /></>,
    skull: <><circle cx="12" cy="10" r="7" /><path d="M9 16v3h6v-3M8.5 10h.1M15.4 10h.1M9 13c1.7 1.2 2.3 1.2 3 0 .7 1.2 1.3 1.2 3 0" /></>,
    grid: <><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></>,
    alert: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5M12 16h.01" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    redo: <><path d="M4 8V4m0 0h4M4 4l3.1 3.1A7 7 0 1 1 5 15" /><path d="M4 4 2.8 5.2" /></>,
  }
  return <svg {...common}>{paths[name] || paths.grid}</svg>
}

function unique(values) {
  return [...new Set(values)]
}

function assetPath(path) {
  if (!path) return path
  if (/^(data:|https?:)/.test(String(path))) return path
  const base = String(path).replace(/^\/+/, '').startsWith('site-assets/')
    ? (import.meta.env.BASE_URL || '/')
    : (import.meta.env.VITE_ASSET_BASE || import.meta.env.BASE_URL || '/')
  return `${base.replace(/\/?$/, '/')}${String(path).replace(/^\/+/, '')}`
}

function answerLetters(stem) {
  return unique((stem.answer || []).map((item) => String(item)))
}

function answerValues(stem) {
  return (stem.answer || []).map((item) => String(item))
}

function isRankingStem(stem) {
  return stem.answerMode === '排序'
}

function isFillStem(stem) {
  return stem.answerMode === '填空'
}

function isMultiStem(group, stem) {
  return !isFillStem(stem) && (stem.answerMode === '多选' || isRankingStem(stem))
}

function normalizeSelection(selection) {
  return unique((selection || []).map((item) => String(item))).sort()
}

function isUnresolvedStem(stem) {
  return stem.answerState === '待补答案' || stem.answerState === '待原题页核对' || stem.answerMode === '待核对' || answerLetters(stem).length === 0
}

function sameAnswer(a, b, ordered = false) {
  if (ordered) return JSON.stringify(unique((a || []).map((item) => String(item)))) === JSON.stringify(unique((b || []).map((item) => String(item))))
  return JSON.stringify(normalizeSelection(a)) === JSON.stringify(normalizeSelection(b))
}

function normalizeFillValue(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[－—–~至]/g, '～')
    .replace(/[，,]/g, '、')
}

function stemIsCorrect(selection, stem) {
  const candidates = [isFillStem(stem) ? answerValues(stem) : answerLetters(stem), ...(stem.acceptedAnswers || [])]
  if (isFillStem(stem)) {
    const normalize = (value) => stem.ignorePunctuation
      ? normalizeFillValue(value).replace(/[，,、；;。.!！?？“”"'‘’：:《》〈〉（）()]/g, '')
      : normalizeFillValue(value)
    return candidates.some((candidate) => candidate.length === (selection || []).length && candidate.every((value, index) => normalize(value) === normalize(selection[index])))
  }
  return candidates.some((candidate) => sameAnswer(selection, candidate, isRankingStem(stem)))
}

function readLocalStorage(key, fallback) {
  if (typeof window === 'undefined') return fallback
  try {
    return JSON.parse(window.localStorage.getItem(key) || JSON.stringify(fallback))
  } catch {
    return fallback
  }
}

function groupStorageKey(subject, groupId) {
  return subject === 'med' ? groupId : `${subject}:${groupId}`
}

function groupAnswerStorageKey(subject, group) {
  const key = groupStorageKey(subject, group.id)
  return group.answerRevision ? `${key}:${group.answerRevision}` : key
}

function omitStudyRecords(records, storageIds) {
  let changed = false
  const next = {}
  for (const [key, value] of Object.entries(records)) {
    if (storageIds.has(key)) {
      changed = true
    } else {
      next[key] = value
    }
  }
  return changed ? next : records
}

function readFavorites() {
  const stored = readLocalStorage('study-favorites-v1', null)
  const items = stored?.version === 1 && Array.isArray(stored.items)
    ? stored.items
    : readLocalStorage('med-favorites', [])
  return Array.isArray(items) ? unique(items.map((item) => String(item))) : []
}

function topicCounts(groups) {
  const counts = {}
  for (const group of groups) counts[group.topic] = (counts[group.topic] || 0) + group.stems.length
  return counts
}

function navigationLectureIds(subject, group) {
  const override = subject === 'med' ? MED_CHAPTER_OVERRIDES[group.id] : null
  const ids = override || (chapterLectureIds(group).length ? chapterLectureIds(group) : (group.lectureEvidence?.lectureId ? [group.lectureEvidence.lectureId] : []))
  if (subject !== 'med') return unique(ids.map((id) => String(id)).filter(Boolean))
  const range = MED_LECTURE_TOPIC_RANGES[group.topic]
  if (!range) return unique(ids.map((id) => String(id)).filter(Boolean))
  return unique(ids.map((id) => String(id)).filter(Boolean)).filter((id) => {
    if (!/^lecture-\d+$/.test(id)) return true
    const number = Number(String(id).replace('lecture-', ''))
    return number >= range[0] && number <= range[1]
  })
}

function lectureChapterTree(content, subject) {
  const lectures = content.lectures || []
  const lectureMap = new Map(lectures.map((lecture) => [lecture.id, lecture]))
  const topics = unique((content.topics || []).filter((item) => item !== '全部'))
  topics.sort((a, b) => Number(b === FOUR_FOCUS) - Number(a === FOUR_FOCUS))
  return topics.map((topic) => {
    if (topic === FOUR_FOCUS) return { topic, chapters: [] }
    const topicGroups = content.groups.filter((group) => group.topic === topic)
    const chapterStats = new Map()
    let unassignedStemCount = 0
    const unassignedGroupIds = []
    for (const group of topicGroups) {
      const lectureIds = navigationLectureIds(subject, group).filter((id) => lectureMap.has(id))
      if (!lectureIds.length) {
        unassignedStemCount += group.stems.length
        unassignedGroupIds.push(group.id)
      }
      for (const lectureId of lectureIds) {
        const previous = chapterStats.get(lectureId) || { groupCount: 0, stemCount: 0, groupIds: [] }
        const assignedStemCount = group.stems.filter((stem) => stem.lectureId === lectureId).length || group.stems.length
        chapterStats.set(lectureId, {
          groupCount: previous.groupCount + 1,
          stemCount: previous.stemCount + assignedStemCount,
          groupIds: previous.groupIds.includes(group.id) ? previous.groupIds : [...previous.groupIds, group.id],
        })
      }
    }
    const chapters = lectures
      .filter((lecture) => chapterStats.has(lecture.id))
      .map((lecture) => ({ ...lecture, ...chapterStats.get(lecture.id) }))
    if (unassignedStemCount) chapters.push({ id: `unassigned:${topic}`, title: '未关联讲义', groupCount: 0, stemCount: unassignedStemCount, groupIds: unassignedGroupIds, unassigned: true })
    return { topic, chapters }
  })
}

function biochemistryParentForTopic(topic) {
  return Object.entries(BIOCHEMISTRY_DIRECTORY).find(([, topics]) => topics.includes(topic))?.[0] || ''
}

function App({ testPaper = null, onExitTest, onReturnToQuestions, initialView = 'questions' } = {}) {
  const [subject, setSubject] = useState(testPaper?.subject || 'med')
  const subjectConfig = SUBJECTS[subject] || SUBJECTS.med
  const [loadedContent, setLoadedContent] = useState(null)
  const loadedSubjectRef = useRef(null)
  const [loadError, setLoadError] = useState(null)
  const [storageReady, setStorageReady] = useState(false)
  const [viewMode, setViewMode] = useState(initialView)
  const [memoryKind, setMemoryKind] = useState('mnemonics')
  const [numericTargetId, setNumericTargetId] = useState('')
  const isReferenceView = viewMode === 'mnemonics' || viewMode === 'numbers'
  const isNumericView = viewMode === 'numbers' || (viewMode === 'mnemonics' && memoryKind === 'numbers')
  const content = useMemo(() => loadedContent && loadedSubjectRef.current === subject ? scopeTestContent(loadedContent, viewMode === 'tests' ? TEST_COLLECTIONS[subject] : testPaper) : EMPTY_CONTENT, [loadedContent, testPaper, subject, viewMode])
  const isLoadingContent = loadedContent === null || loadedSubjectRef.current !== subject
  const counts = useMemo(() => topicCounts(content.groups), [content])
  const chapterTree = useMemo(() => lectureChapterTree(content, subject), [content, subject])
  const [topic, setTopic] = useState(testPaper ? '全部' : SUBJECTS.med.defaultTopic)
  const showContentWatermark = subject !== 'politics' && subject !== 'physiology'
    && subject !== 'biochemistry'
    && !(subject === 'surgery' && (topic === '骨科' || topic === '外科总论'))
  const [chapterId, setChapterId] = useState('')
  const [search, setSearch] = useState('')
  const navigationByView = useRef({})
  const [mnemonicSearch, setMnemonicSearch] = useState('')
  const [mnemonicSubject, setMnemonicSubject] = useState('all')
  const [mnemonicChapter, setMnemonicChapter] = useState('')
  const [mnemonicData, setMnemonicData] = useState(null)
  const [mnemonicLoadError, setMnemonicLoadError] = useState(false)
  const [mnemonicLoadAttempt, setMnemonicLoadAttempt] = useState(0)
  const [mnemonicFavorites, setMnemonicFavorites] = useState([])
  const searchInputRef = useRef(null)
  const [typeFilter, setTypeFilter] = useState('全部题型')
  const [selectedTestSources, setSelectedTestSources] = useState([])
  const focusOnly = viewMode === 'tests' && selectedTestSources.length === 1 && selectedTestSources[0] === FOUR_FOCUS
  const testSourceCategories = useMemo(() => {
    const categories = ALL_TEST_CATALOG.filter(source => source.subject === subject).map(source => source.category)
    if (XUECHENG_37_LOADERS[subject]) categories.push(XUECHENG_37_TITLE)
    return unique(categories)
  }, [subject])
  const [groupIndex, setGroupIndex] = useState(0)
  const [jumpGroupId, setJumpGroupId] = useState('')
  const [selections, setSelections] = useState({})
  const [submitted, setSubmitted] = useState({})
  const [favorites, setFavorites] = useState([])
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [notes, setNotes] = useState({})
  const [showSource, setShowSource] = useState(false)
  const [showLectureEvidence, setShowLectureEvidence] = useState(false)
  const [showNote, setShowNote] = useState(false)
  const [showPracticeSettings, setShowPracticeSettings] = useState(false)
  const [showSiteNotice, setShowSiteNotice] = useState(false)
  const studyDialogOpen = showPracticeSettings || showSiteNotice
  const [mobileEvidence, setMobileEvidence] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [evidenceCollapsed, setEvidenceCollapsed] = useState(false)
  const [topbarCollapsed, setTopbarCollapsed] = useState(false)
  const [keyboardStem, setKeyboardStem] = useState(null)
  const { notice: encouragement, recordCompletion, dismiss: dismissEncouragement, popupsEnabled, setPopupsEnabled } = usePracticeEncouragement(
    storageReady && !isReferenceView && !isLoadingContent,
    Boolean(showSource || showLectureEvidence || mobileEvidence || studyDialogOpen),
  )
  const questionCardRef = useRef(null)
  const pendingOptionRef = useRef(null)
  const flushPendingOption = useCallback(() => {
    const button = pendingOptionRef.current
    pendingOptionRef.current = null
    if (button?.isConnected && !button.disabled) button.click()
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const requestedView = params.get('view') || initialView
    if (!testPaper && params.get('memory') === 'numbers') setMemoryKind('numbers')
    if (!testPaper && ['numbers', 'mnemonics'].includes(requestedView)) setMnemonicSearch(params.get('q') || '')
    if (!testPaper && requestedView === 'numbers') setViewMode('numbers')
    if (!testPaper && requestedView === 'tests') setViewMode('tests')
    if (!testPaper && params.get('view') === 'mnemonics') {
      setViewMode('mnemonics')
      setMnemonicSearch(params.get('q') || '')
      if (MNEMONIC_SUBJECTS[params.get('mnemonicSubject')]) setMnemonicSubject(params.get('mnemonicSubject'))
    }
    const savedMnemonics = readLocalStorage('study-mnemonic-favorites-v1', [])
    setMnemonicFavorites(Array.isArray(savedMnemonics) ? savedMnemonics.filter(id => typeof id === 'string') : [])
    const requestedPaper = ALL_TEST_CATALOG.find(paper => paper.id === params.get('paper'))
    const requestedSubject = params.get('subject') || requestedPaper?.subject
    if (!testPaper && requestedView === 'tests' && requestedPaper && requestedPaper.subject === requestedSubject) setSelectedTestSources([requestedPaper.category])
    const storedSubject = SUBJECTS[requestedSubject] ? requestedSubject : readLocalStorage('study-subject', 'med')
    const nextSubject = testPaper?.subject || (SUBJECTS[storedSubject] ? storedSubject : 'med')
    setSubject(nextSubject)
    setTopic(testPaper || requestedView === 'tests' ? '全部' : SUBJECTS[nextSubject].defaultTopic)
    setSelections(readLocalStorage('med-selections', {}))
    setSubmitted(readLocalStorage('med-submitted', {}))
    setFavorites(readFavorites())
    setNotes(readLocalStorage('med-notes', {}))
    setSidebarCollapsed(window.innerWidth <= 720 ? true : readLocalStorage('med-sidebar-collapsed', false))
    setEvidenceCollapsed(readLocalStorage('med-evidence-collapsed', false))
    setTopbarCollapsed(readLocalStorage('study-topbar-collapsed', false))
    if (!testPaper) setShowSiteNotice(!readLocalStorage(STUDY_SITE_NOTICE_KEY, false))
    setStorageReady(true)
  }, [])

  function dismissSiteNotice() {
    setShowSiteNotice(false)
    try { window.localStorage.setItem(STUDY_SITE_NOTICE_KEY, 'true') } catch { /* The notice can still close if storage is unavailable. */ }
  }

  useEffect(() => {
    if (testPaper) return undefined
    const onPopState = () => {
      const requested = new URLSearchParams(window.location.search).get('view')
      const next = ['tests', 'mnemonics', 'numbers'].includes(requested) ? requested : 'questions'
      setMnemonicSearch(new URLSearchParams(window.location.search).get('q') || '')
      setMemoryKind(new URLSearchParams(window.location.search).get('memory') === 'numbers' ? 'numbers' : 'mnemonics')
      selectView(next, false)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [testPaper, viewMode, subject, topic, chapterId, search, typeFilter, selectedTestSources, groupIndex, jumpGroupId, favoritesOnly, keyboardStem, sidebarCollapsed, evidenceCollapsed, topbarCollapsed])

  useEffect(() => {
    if (viewMode !== 'mnemonics' || memoryKind !== 'mnemonics' || mnemonicData || import.meta.env.SSR) return undefined
    let cancelled = false
    setMnemonicLoadError(false)
    import('./data/mnemonics-data.json').then(module => {
      if (!cancelled) setMnemonicData(module.default)
    }).catch(() => { if (!cancelled) setMnemonicLoadError(true) })
    return () => { cancelled = true }
  }, [viewMode, memoryKind, mnemonicData, mnemonicLoadAttempt])

  useEffect(() => {
    if (storageReady) window.localStorage.setItem('study-mnemonic-favorites-v1', JSON.stringify(mnemonicFavorites))
  }, [mnemonicFavorites, storageReady])

  useEffect(() => {
    function focusSearch(event) {
      if (studyDialogOpen) return
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.isComposing && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setTopbarCollapsed(false)
        window.requestAnimationFrame(() => { searchInputRef.current?.focus(); searchInputRef.current?.select() })
      }
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [studyDialogOpen])

  useEffect(() => {
    if (!isReferenceView) return
    const url = new URL(window.location.href)
    if (mnemonicSearch.trim()) url.searchParams.set('q', mnemonicSearch)
    else url.searchParams.delete('q')
    window.history.replaceState(null, '', url)
  }, [isReferenceView, mnemonicSearch, viewMode])

  const mnemonicChapters = useMemo(() => {
    const chapters = new Map()
    for (const item of mnemonicData?.items || []) {
      for (const location of item.locations || [item]) {
        if (mnemonicSubject !== 'all' && mnemonicSubject !== location.subject) continue
        chapters.set(`${location.subject}:${location.chapter}`, `${mnemonicSubject === 'all' ? MNEMONIC_SUBJECTS[location.subject] + ' · ' : ''}${location.chapter}`)
      }
    }
    return [...chapters.entries()]
  }, [mnemonicData, mnemonicSubject])

  const toggleMnemonicFavorite = useCallback((id, alternateIds = []) => {
    const ids = new Set([id, ...alternateIds])
    setMnemonicFavorites(previous => previous.some(item => ids.has(item)) ? previous.filter(item => !ids.has(item)) : [...previous, id])
  }, [])

  function selectMemoryKind(kind) {
    setMemoryKind(kind)
    const url = new URL(window.location.href)
    if (kind === 'numbers') url.searchParams.set('memory', 'numbers')
    else url.searchParams.delete('memory')
    window.history.replaceState(null, '', url)
  }

  function selectView(nextView, updateUrl = true) {
    let nextSubject = subject
    if (nextView !== viewMode) {
      navigationByView.current[viewMode] = { subject, topic, chapterId, search, typeFilter, selectedTestSources, groupIndex, jumpGroupId, favoritesOnly, keyboardStem, sidebarCollapsed, evidenceCollapsed, topbarCollapsed }
      if (nextView !== 'mnemonics') {
        const saved = navigationByView.current[nextView]
        nextSubject = saved?.subject || subject
        if (nextSubject !== subject) { setSubject(nextSubject); setLoadedContent(null) }
        setTopic(saved?.topic || (nextView === 'tests' ? '全部' : SUBJECTS[nextSubject].defaultTopic))
        setChapterId(saved?.chapterId || '')
        setSearch(saved?.search || '')
        setTypeFilter(saved?.typeFilter || '全部题型')
        setSelectedTestSources(saved?.selectedTestSources || [])
        setGroupIndex(saved?.groupIndex || 0)
        setJumpGroupId(saved?.jumpGroupId || '')
        setFavoritesOnly(saved?.favoritesOnly || false)
        setKeyboardStem(saved?.keyboardStem || null)
        if (saved) {
          setSidebarCollapsed(saved.sidebarCollapsed)
          setEvidenceCollapsed(saved.evidenceCollapsed)
          setTopbarCollapsed(saved.topbarCollapsed)
        }
      }
    }
    setViewMode(nextView)
    setShowSource(false)
    setShowLectureEvidence(false)
    setShowNote(false)
    setMobileEvidence(false)
    pendingOptionRef.current = null
    if (updateUrl) {
      const base = nextView === 'questions' ? questionBankUrl(window.location.href) : window.location.href
      const url = new URL(studyViewUrl(base, nextView))
      url.searchParams.set('subject', nextSubject)
      if (nextView === 'tests' || viewMode === 'tests') window.history.pushState(null, '', url)
      else window.history.replaceState(null, '', url)
    }
    window.scrollTo({ top: 0 })
  }

  useEffect(() => {
    if (!storageReady || isReferenceView || (loadedSubjectRef.current === subject && loadedContent)) return undefined
    let cancelled = false
    setLoadedContent(null)
    setLoadError(null)
    const slow = setTimeout(() => {
      if (!cancelled) setLoadError('连接较慢，可以刷新重试或切换其他科目。')
    }, 15_000)
    const loadXuecheng = XUECHENG_37_LOADERS[subject]
    const loadEasyReview = EASY_REVIEW_LOADERS[subject]
    const loadFocus = FOUR_FOCUS_LOADERS[subject]
    Promise.all([
      CONTENT_LOADERS[subject](),
      loadXuecheng ? loadJson(loadXuecheng) : [],
      loadEasyReview ? loadJson(loadEasyReview) : null,
      loadFocus ? loadJson(loadFocus) : null,
    ]).then(([nextContent, groups, easyReview, focus]) => {
      clearTimeout(slow)
      if (cancelled) return
      const organized = organizeChapterPractice(subject === 'politics' ? nextContent : combineSharedClinicalCases(nextContent), subject)
      // Append after chapter sorting so each existing practice sequence keeps its order.
      const newContent = groups.length ? appendSupplement(organized, { groups, pages: [] }) : organized
      loadedSubjectRef.current = subject
      const withReview = easyReview ? appendSupplement(newContent, easyReview) : newContent
      setLoadedContent(focus ? appendSupplement(withReview, focus) : withReview)
    }).catch(() => {
      clearTimeout(slow)
      if (!cancelled) setLoadError('题库数据暂时加载失败，请检查网络后重试。')
    })
    return () => { cancelled = true; clearTimeout(slow) }
  }, [subject, storageReady, viewMode])

  useEffect(() => {
    if (!loadedContent || !storageReady) return
    const migrate = subject === 'politics' ? migratePoliticsAnswers : migrateJoinedCaseAnswers
    const previous = migrate(selections, submitted, loadedContent.groups)
    const indexed = subject === 'med' ? migrateHemolysisLabAnswers(previous.selections, previous.submitted, loadedContent.groups) : previous
    const migrated = subject === 'politics' ? indexed : migrateSharedClinicalCases(subject, indexed.selections, indexed.submitted, favorites, notes, loadedContent.groups)
    if (migrated.selections !== selections) setSelections(migrated.selections)
    if (migrated.submitted !== submitted) setSubmitted(migrated.submitted)
    if (migrated.favorites && migrated.favorites !== favorites) setFavorites(migrated.favorites)
    if (migrated.notes && migrated.notes !== notes) setNotes(migrated.notes)
  }, [subject, loadedContent, storageReady])

  useEffect(() => {
    if (!chapterId || !loadedContent || typeof window === 'undefined') return undefined
    const frame = window.requestAnimationFrame(() => {
      document.querySelector('[data-study-content]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [chapterId, loadedContent])

  useEffect(() => { if (storageReady && !testPaper && viewMode !== 'tests') window.localStorage.setItem('study-subject', JSON.stringify(subject)) }, [storageReady, subject])
  useEffect(() => { if (storageReady) window.localStorage.setItem('med-selections', JSON.stringify(selections)) }, [selections, storageReady])
  useEffect(() => { if (storageReady) window.localStorage.setItem('med-submitted', JSON.stringify(submitted)) }, [storageReady, submitted])
  useEffect(() => {
    if (!storageReady) return
    window.localStorage.setItem('study-favorites-v1', JSON.stringify({ version: 1, items: favorites }))
    window.localStorage.setItem('med-favorites', JSON.stringify(favorites))
  }, [favorites, storageReady])
  useEffect(() => { if (storageReady) window.localStorage.setItem('med-notes', JSON.stringify(notes)) }, [notes, storageReady])
  useEffect(() => { if (storageReady && !testPaper && viewMode !== 'tests') window.localStorage.setItem('med-sidebar-collapsed', JSON.stringify(sidebarCollapsed)) }, [sidebarCollapsed, storageReady])
  useEffect(() => { if (storageReady && !testPaper && viewMode !== 'tests') window.localStorage.setItem('med-evidence-collapsed', JSON.stringify(evidenceCollapsed)) }, [evidenceCollapsed, storageReady])
  useEffect(() => { if (storageReady && !testPaper && viewMode !== 'tests') window.localStorage.setItem('study-topbar-collapsed', JSON.stringify(topbarCollapsed)) }, [topbarCollapsed, storageReady])

  const favoriteCounts = useMemo(() => {
    const byTopic = {}
    const byChapter = {}
    let total = 0
    for (const group of content.groups) {
      if (!favorites.includes(groupStorageKey(subject, group.id))) continue
      byTopic[group.topic] = (byTopic[group.topic] || 0) + 1
      for (const lectureId of navigationLectureIds(subject, group)) byChapter[lectureId] = (byChapter[lectureId] || 0) + 1
      total += 1
    }
    return { byTopic, byChapter, total }
  }, [content, favorites, subject])
  const currentChapter = chapterTree.flatMap((item) => item.chapters).find((chapter) => chapter.id === chapterId)
  const currentFavoriteCount = chapterId ? (favoriteCounts.byChapter[chapterId] || 0) : (topic === '全部' ? favoriteCounts.total : (favoriteCounts.byTopic[topic] || 0))
  const notebookName = currentChapter ? `${currentChapter.title}收藏本` : (topic === '全部' ? `${subjectConfig.label}收藏本` : `${topic}收藏本`)

  const filteredGroups = useMemo(() => {
    const query = search.trim().toLowerCase()
    const chapterGroupIds = currentChapter?.groupIds || []
    const groups = content.groups.filter((group) => {
      if (chapterId) {
        if (chapterGroupIds.length) {
          if (!chapterGroupIds.includes(group.id)) return false
        } else {
          const groupLectureIds = navigationLectureIds(subject, group)
          if (chapterId.startsWith('unassigned:')) {
            if (groupLectureIds.length) return false
          } else if (!groupLectureIds.includes(chapterId)) return false
        }
      } else if (topic !== '全部' && group.topic !== topic) {
        return false
      }
      if (favoritesOnly && !favorites.includes(groupStorageKey(subject, group.id))) return false
      if (typeFilter !== '全部题型' && group.kindLabel !== typeFilter) return false
      if (viewMode === 'tests' && selectedTestSources.length > 0 && !selectedTestSources.includes(testSourceCategory(group))) return false
      if (!query) return true
      const sourceTerms = viewMode === 'tests' || group.questionAuthor ? [testSourceCategory(group), group.sourceLabel, group.sourceName, group.sourceSection] : []
      const haystack = [group.title, group.topic, group.sourceText, group.promptContext, ...sourceTerms, ...(group.diseaseTags || []), ...group.options.map((item) => item.label), ...group.stems.flatMap((stem) => [stem.text, stem.sharedText, stem.sourceTextForSearch])].join(' ').toLowerCase()
      return haystack.includes(query)
    })
    return chapterId ? originalQuestionsFirst(groups) : groups
  }, [chapterId, content, currentChapter, favorites, favoritesOnly, search, subject, topic, typeFilter, selectedTestSources, viewMode])

  useEffect(() => {
    if (!isLoadingContent && groupIndex >= filteredGroups.length) setGroupIndex(0)
  }, [filteredGroups.length, groupIndex, isLoadingContent])

  const group = (jumpGroupId && filteredGroups.find((item) => item.id === jumpGroupId)) || filteredGroups[groupIndex] || content.groups[0]
  const groupNotice = group.questionAuthor
    ? `${group.sourceSection} · 原稿第 ${group.sourceQuestion} 题`
    : group.studyNotice || (group.supplement
    ? `${group.sourceLabel || '教师课后巩固'} · ${group.sourceSection} · 第 ${group.sourceQuestion} 题 · ${group.supplementNotice || '原资料答案，尚未按讲义逐项复核'}${group.reviewIssues?.length ? `；${group.reviewIssues.join('；')}` : ''}`
    : '')
  const groupStorageId = groupStorageKey(subject, group.id)
  const answerStorageId = groupAnswerStorageKey(subject, group)
  const currentSelections = selections[answerStorageId] || {}
  const isSubmitted = Boolean(submitted[answerStorageId])
  const waitingForAnswers = Boolean(group.pendingAnswers && group.stems.every(isUnresolvedStem))
  const activeStemIndex = keyboardStem?.groupId === answerStorageId
    ? Math.min(keyboardStem.index, Math.max(0, group.stems.length - 1)) : 0
  const currentPage = content.pages.find((item) => item.page === group.page && item.sourceKey === group.sourceKey)
  const favorite = favorites.includes(groupStorageId)
  const activeSystem = group.topic || topic
  const systemStorageIds = useMemo(() => new Set(
    content.groups
      .filter((item) => item.topic === activeSystem)
      .map((item) => groupAnswerStorageKey(subject, item)),
  ), [activeSystem, content, subject])
  const systemAttemptedGroups = useMemo(() => {
    let total = 0
    for (const storageId of systemStorageIds) {
      if (selections[storageId] || submitted[storageId]) total += 1
    }
    return total
  }, [selections, submitted, systemStorageIds])

  function updateSelection(stemIndex, key) {
    if (isSubmitted) return
    const stem = group.stems[stemIndex]
    setSelections((previous) => {
      const nextGroup = { ...(previous[answerStorageId] || {}) }
      const ordered = isRankingStem(stem)
      const current = ordered ? unique((nextGroup[stemIndex] || []).map((item) => String(item))) : normalizeSelection(nextGroup[stemIndex])
      const multi = isMultiStem(group, stem)
      if (multi) {
        nextGroup[stemIndex] = current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
      } else {
        nextGroup[stemIndex] = current.includes(key) ? [] : [key]
      }
      return { ...previous, [answerStorageId]: nextGroup }
    })
  }

  function updateFillSelection(stemIndex, blankIndex, value) {
    if (isSubmitted) return
    setSelections((previous) => {
      const nextGroup = { ...(previous[answerStorageId] || {}) }
      const current = [...(nextGroup[stemIndex] || [])]
      current[blankIndex] = value
      nextGroup[stemIndex] = current
      return { ...previous, [answerStorageId]: nextGroup }
    })
  }

  const submitGroup = useCallback(() => {
    if (!isSubmitted && groupHasResponses(group, currentSelections)) recordCompletion(answerStorageId)
    setSubmitted((previous) => ({ ...previous, [answerStorageId]: true }))
  }, [answerStorageId, currentSelections, group, isSubmitted, recordCompletion])

  const redoGroup = useCallback(() => {
    setSubmitted((previous) => {
      const next = { ...previous }
      delete next[answerStorageId]
      return next
    })
    if (waitingForAnswers || group.selfReview) return
    setSelections((previous) => {
      const next = { ...previous }
      delete next[answerStorageId]
      return next
    })
    setShowSource(false)
    setShowLectureEvidence(false)
    setShowNote(false)
  }, [answerStorageId, waitingForAnswers, group.selfReview])

  function redoSystem() {
    if (!activeSystem || activeSystem === '全部' || !systemStorageIds.size) return
    if (typeof window !== 'undefined') {
      const confirmed = window.confirm(`确认重做“${activeSystem}”系统？\n\n将清空该系统 ${systemStorageIds.size} 个题组的选择和提交记录；收藏与笔记会保留。`)
      if (!confirmed) return
    }
    setSelections((previous) => omitStudyRecords(previous, systemStorageIds))
    setSubmitted((previous) => omitStudyRecords(previous, systemStorageIds))
    selectTopic(activeSystem)
    setMobileEvidence(false)
  }

  const goTo = useCallback((offset) => {
    if (!filteredGroups.length) return
    setKeyboardStem(null)
    setJumpGroupId('')
    setGroupIndex((previous) => (previous + offset + filteredGroups.length) % filteredGroups.length)
    setShowSource(false)
    setShowLectureEvidence(false)
    setShowNote(false)
  }, [filteredGroups.length])

  function lockStem(event) {
    const row = event.target.closest('[data-stem-index]')
    if (row) {
      flushPendingOption()
      setKeyboardStem({ groupId: answerStorageId, index: Number(row.dataset.stemIndex) })
    }
  }

  useEffect(() => {
    let shiftTap = null

    function canUseLectureShortcut(event) {
      if (studyDialogOpen) return false
      if (isReferenceView || encouragement) return false
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229
        || event.altKey || event.ctrlKey || event.metaKey) return false
      const target = event.target instanceof Element ? event.target : null
      const editable = target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"]')
      if (!showLectureEvidence && editable && !editable.matches('.fill-answers input')) return false
      return !isLoadingContent && filteredGroups.length > 0 && !showSource
    }

    function toggleLecture(event) {
      event.preventDefault()
      event.stopPropagation()
      if (showLectureEvidence) {
        setShowLectureEvidence(false)
        return
      }
      const evidence = lectureForStem(group, activeStemIndex)
      setShowLectureEvidence(evidence || { title: '暂无对应讲义原页' })
    }

    function cancelShiftTap() {
      shiftTap = null
    }

    function handleLectureKeyDown(event) {
      if (event.key === 'Shift') {
        if (event.repeat) return
        // Wait for release so Shift+letter, Shift+Tab and other combinations remain normal.
        shiftTap = !shiftTap && canUseLectureShortcut(event) ? (event.code || 'Shift') : null
        return
      }
      cancelShiftTap()
      if (event.key === 'Escape' && showLectureEvidence && canUseLectureShortcut(event)) {
        if (!event.repeat) toggleLecture(event)
      }
    }

    function handleLectureKeyUp(event) {
      const singleShift = event.key === 'Shift' && shiftTap
        && (shiftTap === 'Shift' || event.code === shiftTap)
      cancelShiftTap()
      if (singleShift && canUseLectureShortcut(event)) toggleLecture(event)
    }

    window.addEventListener('keydown', handleLectureKeyDown, true)
    window.addEventListener('keyup', handleLectureKeyUp, true)
    window.addEventListener('blur', cancelShiftTap)
    window.addEventListener('pointerdown', cancelShiftTap, true)
    return () => {
      window.removeEventListener('keydown', handleLectureKeyDown, true)
      window.removeEventListener('keyup', handleLectureKeyUp, true)
      window.removeEventListener('blur', cancelShiftTap)
      window.removeEventListener('pointerdown', cancelShiftTap, true)
    }
  }, [activeStemIndex, encouragement, filteredGroups.length, group, isLoadingContent, showLectureEvidence, showSource, studyDialogOpen, viewMode])

  useEffect(() => {
    if (isReferenceView || isLoadingContent || !filteredGroups.length || showSource || showLectureEvidence || mobileEvidence || encouragement || studyDialogOpen) return undefined
    let sequence = ''
    let timer

    function clearSequence() {
      window.clearTimeout(timer)
      sequence = ''
      pendingOptionRef.current = null
    }

    function handleStudyKey(event) {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) {
        clearSequence()
        return
      }
      const target = event.target instanceof Element ? event.target : null
      const editable = target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"]')
      const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
      const fillInput = editable?.matches('.fill-answers input') ? editable : null
      const control = target?.closest('button, a, summary, [role="button"]')
      if (control && !control.matches('.answer-chip, .question-card-bottom .primary-button, .pager-button')) return

      if (plain && ['a', 'd', 'w', 'e'].includes(event.key) && (!editable || fillInput)) {
        const row = fillInput?.closest('[data-stem-index]') || questionCardRef.current.querySelector(`[data-stem-index="${activeStemIndex}"]`)
        const rowInputs = [...(row?.querySelectorAll('.fill-answers input:not(:disabled)') || [])]
        if (fillInput || rowInputs.length) {
          flushPendingOption()
          clearSequence()
          event.preventDefault()
          if (event.repeat) return
          const rows = [...questionCardRef.current.querySelectorAll('[data-stem-index]')]
            .map(item => ({ row: item, inputs: [...item.querySelectorAll('.fill-answers input:not(:disabled)')] }))
            .filter(item => item.inputs.length)
          const next = fillNavigationTarget(rows.map(item => item.inputs), rows.findIndex(item => item.row === row), fillInput, event.key)
          if (next && next !== fillInput) {
            next.focus({ preventScroll: true })
            next.select()
            next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
          }
          return
        }
      }
      if (editable && !(plain && fillInput && event.key === 'Enter')) {
        clearSequence()
        return
      }

      if (plain && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) {
        flushPendingOption()
        clearSequence()
        event.preventDefault()
        if (event.repeat) return
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          goTo(event.key === 'ArrowRight' ? 1 : -1)
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          const rows = [...questionCardRef.current.querySelectorAll('[data-stem-index]')]
          const index = Math.min(Math.max(activeStemIndex + (event.key === 'ArrowDown' ? 1 : -1), 0), rows.length - 1)
          if (index < 0) return
          setKeyboardStem({ groupId: answerStorageId, index })
          const next = rows[index].querySelector('.fill-answers input:not(:disabled)') || rows[index]
          next.focus({ preventScroll: true })
          if (next.matches('.fill-answers input')) next.select()
          rows[index].scrollIntoView({ block: 'nearest', inline: 'nearest' })
        } else {
          if (isSubmitted) redoGroup()
          else submitGroup()
        }
        return
      }
      if (isSubmitted) return
      const character = shortcutCharacter(event)
      if (!character) {
        clearSequence()
        return
      }
      const row = questionCardRef.current.querySelector(`[data-stem-index="${activeStemIndex}"]`)
      const choices = [...(row?.querySelectorAll('.answer-chip:not(:disabled)') || [])]
        .map(button => ({ button, shortcut: optionShortcut(button.dataset.optionLabel) }))
        .filter(choice => choice.shortcut)
      let nextSequence = sequence + character
      let match = matchShortcut(choices, nextSequence)
      if (!match.matches) {
        flushPendingOption()
        nextSequence = character
        match = matchShortcut(choices, nextSequence)
      }
      if (!match.matches) {
        clearSequence()
        return
      }
      event.preventDefault()
      if (event.repeat) return
      clearSequence()
      if (match.exact && !match.hasLonger) {
        match.exact.button.click()
      } else {
        sequence = nextSequence
        pendingOptionRef.current = match.exact?.button || null
        // Wait briefly only for ambiguous labels such as ① / ⑩ or A / AA.
        timer = window.setTimeout(() => {
          clearSequence()
          match.exact?.button.click()
        }, 500)
      }
    }

    window.addEventListener('keydown', handleStudyKey)
    window.addEventListener('blur', clearSequence)
    return () => {
      window.removeEventListener('keydown', handleStudyKey)
      window.removeEventListener('blur', clearSequence)
      clearSequence()
    }
  }, [activeStemIndex, answerStorageId, encouragement, filteredGroups.length, flushPendingOption, goTo, isLoadingContent, isSubmitted, mobileEvidence, redoGroup, showLectureEvidence, showSource, studyDialogOpen, submitGroup, viewMode])

  function jumpTo(index) {
    if (!filteredGroups.length) return
    setJumpGroupId('')
    setGroupIndex(Math.min(Math.max(index, 0), filteredGroups.length - 1))
    setShowSource(false)
    setShowLectureEvidence(false)
    setShowNote(false)
  }

  function toggleFavorite() {
    setFavorites((previous) => previous.includes(groupStorageId) ? previous.filter((id) => id !== groupStorageId) : [...previous, groupStorageId])
  }

  useEffect(() => {
    let optionTap = null
    const cancel = () => { optionTap = null }
    function allowed(event) {
      const target = event.target instanceof Element ? event.target : null
      return !isReferenceView && !isLoadingContent && filteredGroups.length > 0
        && !showSource && !showLectureEvidence && !encouragement && !studyDialogOpen
        && !event.defaultPrevented && !event.isComposing && event.keyCode !== 229
        && !event.ctrlKey && !event.metaKey && !event.shiftKey
        && !event.getModifierState?.('AltGraph')
        && !target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="dialog"]')
    }
    function down(event) {
      if (event.key !== 'Alt') { cancel(); return }
      if (event.repeat) return
      // Commit only on release; Option combinations and Option-click stay normal.
      optionTap = !optionTap && allowed(event) ? (event.code || 'Alt') : null
    }
    function up(event) {
      const single = event.key === 'Alt' && optionTap && (optionTap === 'Alt' || event.code === optionTap)
      cancel()
      if (!single || !allowed(event)) return
      event.preventDefault()
      event.stopPropagation()
      toggleFavorite()
    }
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up, true)
    window.addEventListener('blur', cancel)
    window.addEventListener('pointerdown', cancel, true)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up, true)
      window.removeEventListener('blur', cancel)
      window.removeEventListener('pointerdown', cancel, true)
    }
  }, [encouragement, filteredGroups.length, groupStorageId, isLoadingContent, showLectureEvidence, showSource, studyDialogOpen, viewMode])

  function toggleFavoriteNotebook() {
    setFavoritesOnly((value) => !value)
    setJumpGroupId('')
    setGroupIndex(0)
    setShowSource(false)
    setShowLectureEvidence(false)
    setShowNote(false)
  }

  function showAllGroupsInChapter() {
    setFavoritesOnly(false)
    setJumpGroupId('')
    setSearch('')
    setTypeFilter('全部题型')
    setGroupIndex(0)
  }

  function selectTopic(nextTopic) {
    if (viewMode === 'tests') {
      if (nextTopic === FOUR_FOCUS) {
        changeTestSources([FOUR_FOCUS])
        return
      }
      if (focusOnly) changeTestSources([])
    }
    setTopic(nextTopic)
    setChapterId('')
    setJumpGroupId('')
    setSearch('')
    setTypeFilter('全部题型')
    setFavoritesOnly(false)
    setGroupIndex(0)
    setShowSource(false)
    setShowLectureEvidence(false)
    setShowNote(false)
    if (typeof window !== 'undefined') window.requestAnimationFrame(() => window.scrollTo({ top: 0, left: 0, behavior: 'auto' }))
  }

  function selectChapter(nextChapterId) {
    if (focusOnly) changeTestSources([])
    const chapter = chapterTree.flatMap((item) => item.chapters).find((item) => item.id === nextChapterId)
    if (!chapter) return
    setChapterId(nextChapterId)
    setJumpGroupId(chapter.groupIds?.[0] || '')
    if (!chapter.unassigned) {
      const parent = chapterTree.find((item) => item.chapters.some((item) => item.id === nextChapterId))
      if (parent) {
        setTopic(parent.topic)
      }
    }
    setSearch('')
    setTypeFilter('全部题型')
    setFavoritesOnly(false)
    setGroupIndex(0)
    setShowSource(false)
    setShowLectureEvidence(false)
    setShowNote(false)
    setMobileEvidence(false)
    if (typeof window !== 'undefined') {
      if (window.innerWidth <= 720) setSidebarCollapsed(true)
      else setSidebarCollapsed(false)
    }
  }

  function changeTestSources(nextSources) {
    setSelectedTestSources(nextSources)
    const url = new URL(window.location.href)
    if (nextSources.length === 1 && nextSources[0] === FOUR_FOCUS) {
      url.searchParams.set('paper', subject + '-four-focus')
      setSearch('')
      setTypeFilter('全部题型')
      setFavoritesOnly(false)
    } else {
      url.searchParams.delete('paper')
    }
    if (nextSources.includes(FOUR_FOCUS) || focusOnly) {
      setTopic('全部')
      setChapterId('')
    }
    url.searchParams.set('subject', subject)
    window.history.replaceState(null, '', url)
    setJumpGroupId('')
    setGroupIndex(0)
  }

  function switchSubject(nextSubject) {
    if (nextSubject === subject) return
    const nextConfig = SUBJECTS[nextSubject]
    setSubject(nextSubject)
    const keepFocus = focusOnly && FOUR_FOCUS_LOADERS[nextSubject]
    setSelectedTestSources(keepFocus ? [FOUR_FOCUS] : [])
    const url = new URL(window.location.href)
    url.searchParams.set('subject', nextSubject)
    if (keepFocus) url.searchParams.set('paper', nextSubject + '-four-focus')
    else url.searchParams.delete('paper')
    window.history.replaceState(null, '', url)
    setTopic(viewMode === 'tests' ? '全部' : nextConfig.defaultTopic)
    setChapterId('')
    setJumpGroupId('')
    setSearch('')
    setTypeFilter('全部题型')
    setGroupIndex(0)
    setShowSource(false)
    setShowLectureEvidence(false)
    setShowNote(false)
    setMobileEvidence(false)
    if (typeof window !== 'undefined' && window.innerWidth > 720) setSidebarCollapsed(false)
  }

  function openPracticeSettings() {
    setShowPracticeSettings(true)
  }

  if (isLoadingContent && !isReferenceView) {
    return (
      <main className="app-loading" aria-live="polite">
        <div className="app-loading-mark"><Icon name="book" size={26} stroke="white" /></div>
        <strong>{loadError || `正在加载${subjectConfig.label}题库`}</strong>
        <span>{loadError ? '已加载的学习记录不会丢失。' : '首次进入只下载当前科目，切换其他科目时再加载。'}</span>
        {loadError && <button className="primary-button app-loading-retry" onClick={() => {
          const url = new URL(window.location.href)
          url.searchParams.set('subject', subject)
          window.history.replaceState(null, '', url)
          window.location.reload()
        }}>刷新重试 <Icon name="right" size={16} /></button>}
        <div className="subject-switch" aria-label="加载时切换科目">{Object.entries(SUBJECTS).sort(([a], [b]) => (a === 'politics') - (b === 'politics')).map(([key, item]) => <button key={key} className={subject === key ? 'active' : ''} onClick={() => switchSubject(key)}>{item.label}</button>)}</div>
      </main>
    )
  }

  return (
    <div className={`app-shell ${topbarCollapsed ? 'topbar-collapsed' : ''} ${isReferenceView ? 'mnemonic-mode' : ''}`}>
      <div className="topbar-region">
        <header id="study-topbar" className="topbar" hidden={topbarCollapsed}>
          <div className="brand-lockup">
            <div className="brand-mark"><Icon name="book" size={23} stroke="white" /></div>
            <div className="brand-copy"><strong>{testPaper ? testPaper.title : viewMode === 'tests' ? `${subjectConfig.label} · 补充测试` : viewMode === 'numbers' ? '内外科 · 数字填空' : viewMode === 'mnemonics' ? '西综速记库' : subjectConfig.title}</strong><span>{isReferenceView ? '口诀 · 数字 · 对应知识点' : subjectConfig.subtitle}</span></div>
          </div>
          <div className="study-mode-switch" aria-label="学习内容">{testPaper ? <><button onClick={onReturnToQuestions}>题库</button><button className="active" onClick={onExitTest}>全部测试</button></> : <><button className={viewMode === 'questions' ? 'active' : ''} aria-pressed={viewMode === 'questions'} onClick={() => selectView('questions')}>题库</button><button className={viewMode === 'mnemonics' ? 'active' : ''} aria-pressed={viewMode === 'mnemonics'} onClick={() => selectView('mnemonics')}>速记</button><button className={viewMode === 'numbers' ? 'active' : ''} aria-pressed={viewMode === 'numbers'} onClick={() => selectView('numbers')}>数字填空</button><button className={viewMode === 'tests' ? 'active' : ''} aria-pressed={viewMode === 'tests'} onClick={() => selectView('tests')}>补充测试</button></>}</div>
          {!testPaper && !isNumericView && <div className="subject-switch" aria-label="选择科目">
            {viewMode === 'mnemonics' ? <><button className={mnemonicSubject === 'all' ? 'active' : ''} aria-pressed={mnemonicSubject === 'all'} onClick={() => { setMnemonicSubject('all'); setMnemonicChapter('') }}>五科</button>{Object.entries(MNEMONIC_SUBJECTS).map(([key, label]) => <button key={key} className={mnemonicSubject === key ? 'active' : ''} aria-pressed={mnemonicSubject === key} onClick={() => { setMnemonicSubject(key); setMnemonicChapter('') }}>{label}</button>)}</> : Object.entries(SUBJECTS).sort(([a], [b]) => (a === 'politics') - (b === 'politics')).map(([key, item]) => <button key={key} className={subject === key ? 'active' : ''} onClick={() => switchSubject(key)}>{item.label}</button>)}
          </div>}
          {!isReferenceView ? <div className="progress-strip">
            <span>本轮进度</span><strong>{filteredGroups.length ? `${Math.min(groupIndex + 1, filteredGroups.length)} / ${filteredGroups.length} 组` : '暂无匹配题组'}</strong>
            <div className="progress-bar"><i style={{ width: `${filteredGroups.length ? ((groupIndex + 1) / filteredGroups.length) * 100 : 0}%` }} /></div>
            <span>{filteredGroups.length ? Math.round(((groupIndex + 1) / filteredGroups.length) * 100) : 0}%</span>
          </div> : null}
          <div className="top-actions">
            <label className="search-box"><Icon name="search" size={18} /><input ref={searchInputRef} value={isReferenceView ? mnemonicSearch : search} onChange={(event) => { if (isReferenceView) setMnemonicSearch(event.target.value); else { setSearch(event.target.value); setJumpGroupId(''); setGroupIndex(0) } }} placeholder={isReferenceView ? '搜索口诀 / 数字 / 疾病 / 知识点' : '搜索题目 / 关键词'} aria-label={isReferenceView ? '搜索速记与数字' : '搜索题目'} />{(isReferenceView ? mnemonicSearch : search) ? <button className="search-clear" aria-label="清空搜索" type="button" onClick={() => { if (isReferenceView) setMnemonicSearch(''); else { setSearch(''); setGroupIndex(0) } searchInputRef.current?.focus() }}>×</button> : <kbd>⌘ K</kbd>}</label>
            {!isNumericView && (viewMode === 'mnemonics' ? <label className="filter-box"><Icon name="sliders" size={17} /><select aria-label="筛选口诀章节" value={mnemonicChapter} onChange={event => setMnemonicChapter(event.target.value)}><option value="">全部章节</option>{mnemonicChapters.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select><Icon name="chevron" size={15} /></label> : <><label className="filter-box"><Icon name="sliders" size={17} /><select value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setJumpGroupId(''); setGroupIndex(0) }}><option>全部题型</option><option>B型题</option><option>单项选择</option><option>填空题</option><option>排序题</option><option>多项选择</option><option>匹配 / 归类</option><option>判断订正</option><option>思路训练</option><option>画图与简答</option><option>复盘笔记</option><option>原题页核对</option></select><Icon name="chevron" size={15} /></label></>)}
            <button type="button" className="icon-button practice-settings-trigger" aria-label="设置" title="学习设置" aria-haspopup="dialog" onClick={openPracticeSettings}><Icon name="settings" size={19} /></button>
          </div>
        </header>
        <button className="topbar-toggle" onClick={() => setTopbarCollapsed((value) => !value)} aria-controls="study-topbar study-chapter-controls" aria-expanded={!topbarCollapsed} aria-label={topbarCollapsed ? '展开顶部栏' : '收起顶部栏'} title={topbarCollapsed ? '展开顶部栏' : '收起顶部栏'}>
          <Icon name={topbarCollapsed ? 'chevron' : 'chevronUp'} size={14} />
          <span>{topbarCollapsed ? '展开顶栏' : '收起顶栏'}</span>
        </button>
      </div>

      {viewMode === 'mnemonics' && <div className="memory-tabs" aria-label="速记内容"><button className={memoryKind === 'mnemonics' ? 'active' : ''} aria-pressed={memoryKind === 'mnemonics'} onClick={() => selectMemoryKind('mnemonics')}>口诀</button><button className={memoryKind === 'numbers' ? 'active' : ''} aria-pressed={memoryKind === 'numbers'} onClick={() => selectMemoryKind('numbers')}>数字</button></div>}
      {isNumericView ? <Suspense fallback={<main className="mnemonic-library" role="status">正在加载讲义数字…</main>}><NumericMemory query={mnemonicSearch} onQueryChange={setMnemonicSearch} key={viewMode} mode={viewMode === 'numbers' ? 'practice' : 'read'} targetId={numericTargetId} onPractice={id => { setNumericTargetId(id || ''); selectView('numbers') }} onRead={id => { setNumericTargetId(id || ''); setMemoryKind('numbers'); selectView('mnemonics'); const url = new URL(window.location.href); url.searchParams.set('memory', 'numbers'); window.history.replaceState(null, '', url) }} /></Suspense> : viewMode === 'mnemonics' ? <Suspense fallback={<main className="mnemonic-library"><p role="status">正在加载口诀库…</p></main>}><MnemonicLibrary data={mnemonicData} query={mnemonicSearch} subject={mnemonicSubject} chapter={mnemonicChapter} favorites={mnemonicFavorites} onFavorite={toggleMnemonicFavorite} onNavigate={(nextSubject, nextChapter) => { setMnemonicSubject(nextSubject); setMnemonicChapter(nextChapter); setMnemonicSearch(''); window.scrollTo({ top: 0 }) }} onClear={() => { setMnemonicSearch(''); setMnemonicSubject('all'); setMnemonicChapter('') }} error={mnemonicLoadError} onRetry={() => setMnemonicLoadAttempt(value => value + 1)} /></Suspense> : <div className={`workspace ${sidebarCollapsed ? 'sidebar-collapsed' : ''} ${evidenceCollapsed ? 'evidence-collapsed' : ''}`}>
        <aside className="sidebar">
          <div className="sidebar-heading"><div className="sidebar-title">{subjectConfig.sectionLabel}</div><button className="sidebar-toggle" onClick={() => setSidebarCollapsed((value) => !value)} aria-label={sidebarCollapsed ? '展开章节目录' : '收起章节目录'}><Icon name={sidebarCollapsed ? 'right' : 'left'} size={17} /></button></div>
          <nav className="topic-nav">
            <button className={`favorite-notebook-link ${favoritesOnly ? 'active' : ''}`} onClick={toggleFavoriteNotebook} aria-pressed={favoritesOnly} title={`${notebookName}，共 ${currentFavoriteCount} 个题组`}>
              <span className="topic-icon"><Icon name={favoritesOnly ? 'bookmarkFill' : 'bookmark'} size={21} /></span><span>{notebookName}</span><em>{currentFavoriteCount}</em>
            </button>
            <div className="topic-nav-label">系统 / 讲义章节</div>
            {chapterTree.map(({ topic: system, chapters }) => (
              <div className="topic-tree" key={system}>
                <button className={`topic-link ${(focusOnly ? system === FOUR_FOCUS : topic === system && !chapterId) ? 'active' : ''}`} onClick={() => selectTopic(system)} aria-expanded={topic === system}>
                  <span className="topic-icon"><Icon name={TOPIC_ICONS[system]} size={22} /></span><span>{system}</span><span className="topic-counts"><em>{counts[system] || 0}</em>{favoriteCounts.byTopic[system] ? <small title={`${favoriteCounts.byTopic[system]} 个收藏题组`}><Icon name="bookmarkFill" size={10} />{favoriteCounts.byTopic[system]}</small> : null}</span>
                </button>
                {topic === system && chapters.length > 0 && <div className="chapter-nav" aria-label={`${system}讲义章节`}>
                  {chapters.map((chapter) => <button key={chapter.id} className={`chapter-link ${chapterId === chapter.id ? 'active' : ''}`} onClick={() => selectChapter(chapter.id)} title={`跳转到${chapter.title}首题`} aria-label={`跳转到${chapter.title}首题`}><span className="chapter-marker" /><span title={chapter.title}>{chapter.title}</span><em>{chapter.stemCount}</em></button>)}
                </div>}
              </div>
            ))}
          </nav>
          <div className="sidebar-footer">
            <div className="source-stat"><span>题库来源</span><strong>{content.meta.sourceLabel || '学成选择题（题目数据版）'}</strong><small>{content.groups.length} 个题组 · {content.groups.reduce((sum, item) => sum + item.stems.length, 0)} 个题干</small></div>
            <div className="lecture-stat"><span>{content.meta.lectureCollectionTitle ? `讲义依据 · ${content.meta.lectureCount} 讲` : '讲义依据'}</span><strong>{content.meta.lectureCollectionTitle ?? (subject === 'politics' ? `${content.meta.groupCount} 组 · ${content.meta.stemCount} 个小题` : `${subjectConfig.label}讲义 PDF 共 ${content.meta.lectureCount} 份`)}</strong><Icon name="file" size={18} /></div>
          </div>
        </aside>

        <main className="main-content">
          {testPaper && <div className="test-paper-bar"><button onClick={onExitTest}>← 全部测试</button><span>{testPaper.title} · {testPaper.stemCount} 个小题</span><span>与原题库共用作答记录</span></div>}
          <div id="study-chapter-controls" hidden={topbarCollapsed}>
            <div className="mobile-topic-row">
              <button className="text-button directory-button" onClick={() => setSidebarCollapsed((value) => !value)}><Icon name={sidebarCollapsed ? 'right' : 'left'} size={16} />{sidebarCollapsed ? '章节' : '收起目录'}</button>
              <select value={focusOnly ? FOUR_FOCUS : topic} onChange={(event) => selectTopic(event.target.value)} aria-label="选择系统">{content.topics.map((item) => <option key={item}>{item}</option>)}</select>
              <select value={chapterId} onChange={(event) => event.target.value ? selectChapter(event.target.value) : selectTopic(topic)} aria-label="选择讲义章节"><option value="">全部讲义章节</option>{chapterTree.map(({ topic: system, chapters }) => chapters.length > 0 ? <optgroup key={system} label={system}>{chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.title}</option>)}</optgroup> : null)}</select>
              {viewMode === 'tests' && <TestSourceFilter key={subject} categories={testSourceCategories} selected={selectedTestSources} onChange={changeTestSources} />}
              <button className={`text-button mobile-favorite-button ${favoritesOnly ? 'selected' : ''}`} onClick={toggleFavoriteNotebook} aria-pressed={favoritesOnly}><Icon name={favoritesOnly ? 'bookmarkFill' : 'bookmark'} size={16} />收藏本 {currentFavoriteCount}</button>
              <button className="text-button" onClick={() => setMobileEvidence((value) => !value)}>{mobileEvidence ? '隐藏讲义' : '显示讲义'} <Icon name="file" size={16} /></button>
              {filteredGroups.length > 0 && activeSystem !== '全部' ? <button className="text-button system-redo-button" onClick={redoSystem} title={`清空${activeSystem}系统全部作答，收藏和笔记保留`} aria-label={`重做${activeSystem}系统，清空全部作答`}><Icon name="redo" size={16} />重做{activeSystem}{systemAttemptedGroups ? ` · ${systemAttemptedGroups}` : ''}</button> : null}
            </div>
            <div className="desktop-chapter-jump">
              <span>章节快速跳转</span>
              <select value={chapterId} onChange={(event) => event.target.value ? selectChapter(event.target.value) : selectTopic(topic)} aria-label="章节快速跳转">
                <option value="">{topic === '全部' ? '全部章节' : `${topic} · 全部章节`}</option>
                {chapterTree.map(({ topic: system, chapters }) => chapters.length > 0 ? <optgroup key={system} label={system}>{chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.title}</option>)}</optgroup> : null)}
              </select>
              {viewMode === 'tests' && <TestSourceFilter key={subject} categories={testSourceCategories} selected={selectedTestSources} onChange={changeTestSources} />}
              {filteredGroups.length > 0 && activeSystem !== '全部' ? <button className="system-redo-button" onClick={redoSystem} title={`清空${activeSystem}系统全部作答，收藏和笔记保留`} aria-label={`重做${activeSystem}系统，清空全部作答`}><Icon name="redo" size={15} />重做{activeSystem}{systemAttemptedGroups ? ` · ${systemAttemptedGroups}` : ''}</button> : null}
            </div>
          </div>
          {!filteredGroups.length && <div className="empty-state"><div className="empty-state-icon"><Icon name={favoritesOnly ? 'bookmark' : 'search'} size={22} /></div><h1>{favoritesOnly ? `${notebookName}暂无题组` : '当前筛选下没有题组'}</h1><p>{favoritesOnly ? '点击题组右上角的“收藏”后，它会自动进入当前科目与章节的收藏本。' : '请尝试清除搜索词、切换章节或选择其他题型。'}</p><button className="primary-button" onClick={favoritesOnly ? showAllGroupsInChapter : () => { setTopic('全部'); setChapterId(''); setJumpGroupId(''); setSearch(''); setTypeFilter('全部题型'); setSelectedTestSources([]); setGroupIndex(0) }}>{favoritesOnly ? '返回本章全部题组' : '显示全部题库'} <Icon name="arrow" size={17} /></button></div>}
          {filteredGroups.length > 0 && <div className={`study-content ${group.originalMatching ? 'original-matching' : ''}`} data-study-content>
          {favoritesOnly && <div className="favorite-notebook-banner"><span className="favorite-notebook-icon"><Icon name="bookmarkFill" size={18} /></span><div><strong>{notebookName}</strong><small>正在复习已收藏题组 · 共 {filteredGroups.length} 组</small></div><button onClick={showAllGroupsInChapter}>退出收藏本</button></div>}
          <div className="breadcrumb"><span>{group.topic === FOUR_FOCUS ? group.sourceSection : group.topic || '综合'}</span>{currentChapter ? <><Icon name="chevron" size={13} /><span>{currentChapter.title}</span></> : null}<Icon name="chevron" size={13} /><span>{viewMode === 'tests' ? testSourceCategory(group) || '补充练习' : group.questionAuthor ? group.kindLabel : group.supplement ? '教师补充' : group.kindLabel}</span>{group.hideSource ? null : <><Icon name="chevron" size={13} /><strong>原题第 {group.page} 页</strong></>}</div>
          <div className="content-heading">
            <div><h1>{group.title || '题库原题'}</h1>{groupNotice && <p>{groupNotice}</p>}</div>
            <div className="heading-actions"><button className={`ghost-button ${favorite ? 'selected' : ''}`} onClick={toggleFavorite} aria-pressed={favorite} title={`${favorite ? `从${group.topic}收藏本移除` : `收藏到${group.topic}收藏本`} · Option（⌥）收藏 / 取消收藏`}><Icon name={favorite ? 'bookmarkFill' : 'bookmark'} size={17} />{favorite ? '已收藏' : '收藏'}</button><button className="ghost-button" onClick={() => setShowNote((value) => !value)}><Icon name="note" size={17} />笔记</button></div>
          </div>

          {showNote && <div className="note-strip"><Icon name="note" size={17} /><input value={notes[groupStorageId] || ''} onChange={(event) => setNotes((previous) => ({ ...previous, [groupStorageId]: event.target.value }))} placeholder="写下你的易错点或记忆口诀…" /></div>}

          <AdaptiveStudyGrid group={group}>
          {group.options.length > 0 && !group.judgement && !group.showOptionText && <OptionBank group={group} />}
          <div className="question-side">
          <section className="question-card" ref={questionCardRef} onClickCapture={lockStem} onFocusCapture={lockStem}>
            <div className="question-card-top"><span className="question-type">{group.kindLabel}</span><span>题组 {groupIndex + 1} / {filteredGroups.length}</span>{group.hideSource ? null : <span>来源页 {group.page}</span>}</div>
            {group.sharedStem ? <div className="shared-stem-panel"><strong>共用题干</strong><p>{group.sharedStem}</p><span>以下 {group.sharedQuestionCount || group.stems.length} 题共用此题干</span></div> : null}
            {group.promptContext ? <div className="shared-stem-panel question-prompt-context"><p>{group.promptContext}</p></div> : null}
            <QuestionList subject={subject} group={group} selections={currentSelections} submitted={isSubmitted} onSelect={updateSelection} onFill={updateFillSelection} activeStemIndex={activeStemIndex} />
            <div className="question-card-bottom">
              {isSubmitted ? <div className={`submit-summary ${waitingForAnswers ? 'pending-answer-summary' : ''}`}><Icon name={waitingForAnswers ? 'file' : 'check'} size={18} /><span>{group.selfReview ? '草稿已保存 · 请对照参考要点自评' : waitingForAnswers ? '已保存作答 · 待补答案，暂不计分' : group.stems.every((stem) => stem.answerState === '暂无参考答案') ? '已提交 · 暂无参考答案，本题不计分' : `已提交 · ${group.stems.filter((stem, index) => !isUnresolvedStem(stem) && stemIsCorrect(currentSelections[index] || [], stem)).length} / ${group.stems.filter((stem) => !isUnresolvedStem(stem)).length} 个题干正确${group.stems.some(isUnresolvedStem) ? ` · ${group.stems.filter(isUnresolvedStem).length} 个待原题核对` : ''}`}</span></div> : <span className="hint-text">{group.selfReview ? '先写下思路，保存后展开参考要点；可随时继续修改草稿。' : waitingForAnswers ? '答案待补；可先完成作答并保存，之后继续修改。' : '完成后按 Enter 或点击按钮提交；排序题按点击先后记录，填空题按空格顺序判分。'}</span>}
              <button className={`primary-button ${isSubmitted ? 'redo-button' : ''}`} onClick={isSubmitted ? redoGroup : submitGroup}>{group.selfReview ? (isSubmitted ? '继续修改草稿' : '保存并查看参考') : waitingForAnswers ? (isSubmitted ? '修改本组作答' : '保存本组作答') : (isSubmitted ? '重新作答' : '提交本题组')}<Icon name={isSubmitted ? 'right' : 'arrow'} size={17} /></button>
            </div>
          </section>

          <div className="bottom-nav"><button className="pager-button" onClick={() => goTo(-1)} title="上一组（←）"><Icon name="left" size={18} />上一组</button><GroupJump key={`${subject}-${groupIndex}-${filteredGroups.length}`} current={groupIndex + 1} total={filteredGroups.length} onJump={jumpTo} /><button className="pager-button" onClick={() => goTo(1)} title="下一组（→）">下一组<Icon name="right" size={18} /></button></div>
          </div>
          </AdaptiveStudyGrid>
          </div>}
        </main>

        {filteredGroups.length ? <EvidencePanel subject={subject} content={content} group={group} page={currentPage} sourceName={group.sourceName || subjectConfig.sourceName} submitted={isSubmitted} setShowSource={setShowSource} setShowLectureEvidence={setShowLectureEvidence} mobileEvidence={mobileEvidence} setMobileEvidence={setMobileEvidence} evidenceCollapsed={evidenceCollapsed} setEvidenceCollapsed={setEvidenceCollapsed} /> : <EmptyEvidence subjectConfig={subjectConfig} evidenceCollapsed={evidenceCollapsed} setEvidenceCollapsed={setEvidenceCollapsed} />}
      </div>}

      {showSource && currentPage && <SourceModal group={group} page={currentPage} pages={content.pages} sourceName={group.sourceName || subjectConfig.sourceName} onClose={() => setShowSource(false)} />}
      {showLectureEvidence && <LectureEvidenceModal notice={group.lectureEvidenceNotice} pages={group.lectureEvidencePages} evidence={typeof showLectureEvidence === 'object' ? showLectureEvidence : group.lectureEvidence} onClose={() => setShowLectureEvidence(false)} />}
      <VisitorCount />
      {showSiteNotice && <StudySiteNotice onClose={dismissSiteNotice} />}
      {showPracticeSettings && <PracticeSettingsDialog enabled={popupsEnabled} onChange={setPopupsEnabled} onClose={() => setShowPracticeSettings(false)} />}
      {encouragement && <EncouragementDialog notice={encouragement} onDismiss={dismissEncouragement} />}
      <div className="site-watermark" aria-hidden="true">
        {!isReferenceView && filteredGroups.length > 0 && group.questionAuthor
          ? <span className="question-author-watermark">出题人：{group.questionAuthor}</span>
          : !isReferenceView && showContentWatermark ? <span>内容制作byBi8bo</span> : null}
        <span>网站制作by戒不掉甜食</span>
      </div>
    </div>
  )
}

function TestSourceFilter({ categories, selected, onChange }) {
  const menuRef = useRef(null)

  useEffect(() => {
    function closeOutside(event) {
      const menu = menuRef.current
      if (menu?.open && !menu.contains(event.target)) menu.open = false
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])

  function closeOnEscape(event) {
    if (event.key !== 'Escape' || !event.currentTarget.open) return
    event.preventDefault()
    event.currentTarget.open = false
    event.currentTarget.querySelector('summary').focus()
  }

  const label = selected.length === 1 && selected[0] === FOUR_FOCUS ? FOUR_FOCUS : selected.length ? `已选 ${selected.length} 个来源` : '全部来源'
  return (
    <details className="test-source-filter" ref={menuRef} onKeyDown={closeOnEscape}>
      <summary aria-label={`题目来源，${label}`}>{label}</summary>
      <div className="test-source-options" role="group" aria-label="筛选题目来源">
        <button type="button" aria-pressed={selected.length === 0} onClick={() => onChange([])}>全部来源</button>
        {categories.map(category => (
          <label key={category}>
            <input
              type="checkbox"
              checked={selected.includes(category)}
              onChange={event => onChange(event.target.checked
                ? [...selected, category]
                : selected.filter(source => source !== category))}
            />
            {category}
          </label>
        ))}
      </div>
    </details>
  )
}

function OptionBank({ group }) {
  const categories = unique(group.options.map((option) => option.category).filter(Boolean))
  const sections = group.optionBankSections?.length
    ? group.optionBankSections.map((section) => ({ title: section.title, options: section.keys.map((key) => group.options.find((option) => option.key === key)).filter(Boolean) }))
    : categories.map((category) => ({ title: category, options: group.options.filter((option) => option.category === category) }))
  const categorized = sections.length > 0
  return (
    <aside className={`option-bank option-rail ${categorized ? 'categorized-option-bank' : ''}`}>
      <div className="section-label"><span>{group.sharedStem ? '各题选项' : '共用选项'}</span><em>{group.kindLabel}</em></div>
      {categorized ? <div className="option-category-list">{sections.map((section) => <section className="option-category" key={section.title}><h3>{section.title}</h3><div className="option-grid">{section.options.map((option) => <div className="shared-option" key={option.key}><b>{option.displayKey || option.key}</b><span>{option.label}</span></div>)}</div></section>)}</div> : <div className="option-grid">{group.options.map((option) => <div className="shared-option" key={option.key}><b>{option.displayKey || option.key}</b><span>{option.label}</span></div>)}</div>}
    </aside>
  )
}

function GroupJump({ current, total, onJump }) {
  const [value, setValue] = useState(String(current))

  function submitJump(event) {
    event.preventDefault()
    const requested = Number.parseInt(value, 10)
    const next = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), total) : current
    setValue(String(next))
    onJump(next - 1)
  }

  return (
    <form className="group-jump" onSubmit={submitJump}>
      <span>跳至</span>
      <input
        type="number"
        inputMode="numeric"
        min="1"
        max={total}
        step="1"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-label={`跳转到第几组，当前范围共 ${total} 组`}
      />
      <span>/ {total} 组</span>
      <button type="submit">跳转</button>
    </form>
  )
}

function QuestionList({ subject, group, selections, submitted, onSelect, onFill, activeStemIndex }) {
  const rows = <div className="stem-list">{group.stems.map((stem, index) => <StemRow key={`${subject}-${group.id}-${index}`} group={group} stem={stem} index={index} selection={selections[index] || []} submitted={submitted} onSelect={onSelect} onFill={onFill} active={activeStemIndex === index} />)}</div>
  if (group.answerLayout === 'rows' || !group.options.some((option) => option.category) || !group.stems.some((stem) => stem.optionCategory)) return rows
  const sizes = new Map()
  for (const option of group.options) sizes.set(option.category, (sizes.get(option.category) || 0) + 1)
  const minTableWidth = Math.max(480, 328 + Math.max(...sizes.values()) * 35)
  return <AdaptiveAnswerLayout minTableWidth={minTableWidth} table={<CategorizedAnswerTable group={group} selections={selections} submitted={submitted} onSelect={onSelect} activeStemIndex={activeStemIndex} />}>{rows}</AdaptiveAnswerLayout>
}

function CategorizedAnswerTable({ group, selections, submitted, onSelect, activeStemIndex }) {
  const categories = unique(group.stems.map((stem) => stem.optionCategory).filter(Boolean))

  return (
    <div className="categorized-answer-tables">
      {categories.map((category) => {
        const options = group.options.filter((option) => option.category === category)
        const rows = group.stems.map((stem, index) => ({ stem, index })).filter(({ stem }) => stem.optionCategory === category)
        return (
          <section className="answer-table-section" key={category}>
            <div className="answer-table-title"><strong>{category}</strong><span>{rows.length} 个{group.sharedStem ? '小题' : '题干'} · {options.length} 个{group.sharedStem ? '选项' : '共用选项'}</span></div>
            <div className="answer-table-scroll">
              <table className="answer-table">
                <thead>
                  <tr>
                    <th className="answer-table-number">题号</th>
                    <th className="answer-table-stem">题干</th>
                    {options.map((option) => <th key={option.key} className="answer-table-option" title={option.label}>{option.displayKey || option.key}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ stem, index }) => <CategorizedAnswerRow key={index} group={group} stem={stem} index={index} options={options} selection={selections[index] || []} submitted={submitted} onSelect={onSelect} active={activeStemIndex === index} />)}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}
    </div>
  )
}

function CategorizedAnswerRow({ group, stem, index, options, selection, submitted, onSelect, active }) {
  const answer = answerLetters(stem)
  const multi = isMultiStem(group, stem)
  const unresolved = isUnresolvedStem(stem)
  const correct = submitted && !unresolved && stemIsCorrect(selection, stem)
  const missed = submitted && !unresolved && answer.some((item) => !selection.includes(item))
  const answerDisplay = stem.answerDisplay || answer.map((item) => group.options.find((option) => option.key === item)?.displayKey || item).join('、')
  const unresolvedLabel = stem.answerState === '待补答案' ? '待补答案' : (stem.answerState === '暂无参考答案' ? '暂无答案' : '待核对')
  const unresolvedResult = stem.answerState === '待补答案' ? '已保存作答 · 待补答案，不计对错' : (stem.answerState === '暂无参考答案' ? '暂无参考答案：暂不自动判分' : '原题页核对：暂不自动判分')

  return (
    <>
      <tr data-stem-index={index} data-keyboard-active={active} tabIndex={0} aria-label={`小题 ${index + 1}`} className={`answer-table-row ${submitted && !unresolved ? (correct ? 'is-correct' : 'is-wrong') : ''}`}>
        <th scope="row" className="answer-table-number"><span>{String(sourceStemNumber(group, stem, index)).padStart(2, '0')}</span></th>
        <td className="answer-table-stem"><div className="answer-table-stem-copy">{stem.image && <img src={assetPath(stem.image)} alt={stem.imageAlt || '题干图片'} />}{stem.text && <p>{stem.text}</p>}<span className={`answer-mode ${(multi || stem.answerMode === '排序') ? 'is-multi' : ''}`}>{unresolved ? unresolvedLabel : (stem.answerMode === '排序' ? '排序' : (multi ? '多选' : stem.answerMode === '判断' ? '判断' : '单选'))}</span></div></td>
        {options.map((option) => {
          const item = option.key
          const label = option.displayKey || item
          const active = selection.includes(item)
          const isAnswer = submitted && !unresolved && answer.includes(item)
          const isMissed = submitted && isAnswer && !active
          const isWrong = submitted && !unresolved && active && !isAnswer
          const stateLabel = isMissed ? '，漏选' : (isWrong ? '，错选' : '')
          return <td key={item} className="answer-table-cell"><button type="button" data-option-label={label} aria-pressed={active} aria-label={`${String(sourceStemNumber(group, stem, index)).padStart(2, '0')}题，选项 ${label}${stateLabel}`} className={`answer-chip ${active ? 'active' : ''} ${isAnswer ? 'answer' : ''} ${isMissed ? 'missed' : ''} ${isWrong ? 'wrong' : ''}`} onClick={() => onSelect(index, item)} disabled={submitted}>{label}</button></td>
        })}
      </tr>
      {submitted && <tr className={`answer-table-result-row ${unresolved ? 'pending' : (correct ? 'ok' : 'bad')}`}><td colSpan={options.length + 2}><span><Icon name={unresolved ? 'file' : (correct ? 'check' : 'alert')} size={15} />{unresolved ? unresolvedResult : (correct ? '正确' : `${group.answerSourceLabel || '讲义答案'}：${answerDisplay}`)}{missed && <span className="missed-legend">橙色 = 漏选</span>}</span></td></tr>}
      {submitted && (stem.explanation || stem.knowledgeConnections?.length) ? <tr className="answer-table-study-row"><td colSpan={options.length + 2}><QuestionStudyNotes stem={stem} /></td></tr> : null}
    </>
  )
}

function StemRow({ group, stem, index, selection, submitted, onSelect, onFill, active: keyboardActive }) {
  const answer = isFillStem(stem) ? answerValues(stem) : answerLetters(stem)
  const multi = isMultiStem(group, stem)
  const ordered = isRankingStem(stem)
  const fill = isFillStem(stem)
  const selfReview = stem.answerMode === '自评'
  const unresolved = isUnresolvedStem(stem)
  const correct = submitted && !unresolved && stemIsCorrect(selection, stem)
  const wrong = submitted && !unresolved && !correct
  const missed = !fill && submitted && !unresolved && answer.some((item) => !selection.includes(item))
  const choiceOptions = group.options.length
    ? group.options.filter((option) => !stem.optionCategory || option.category === stem.optionCategory)
    : answer.map((item) => ({ key: item, displayKey: item }))
  const choiceCategories = unique(choiceOptions.map((option) => option.category).filter(Boolean))
  const fullTextOptions = group.supplementOnly && group.showOptionText
  const compact = !fullTextOptions && !stem.image && !fill && !selfReview && !choiceCategories.length
  const keys = choiceOptions.map((option) => option.key)
  const answerDisplay = stem.answerDisplay || answer.map((item) => group.options.find((option) => option.key === item)?.displayKey || item).join('、')
  const unresolvedLabel = stem.answerState === '待补答案' ? '待补答案' : (stem.answerState === '暂无参考答案' ? '暂无答案' : '待核对')
  const unresolvedResult = stem.answerState === '待补答案' ? '已保存作答 · 待补答案，不计对错' : (stem.answerState === '暂无参考答案' ? '暂无参考答案：暂不自动判分' : '原题页核对：暂不自动判分')
  const renderChoiceButton = (option) => {
    const item = option.key
    const label = option.displayKey || item
    const active = selection.includes(item)
    const isAnswer = submitted && !unresolved && answer.includes(item)
    const isMissed = submitted && isAnswer && !active
    const order = ordered && active ? selection.indexOf(item) + 1 : null
    const isWrong = submitted && !unresolved && active && !isAnswer
    const stateLabel = isMissed ? '，漏选' : (isWrong ? '，错选' : '')
    return <button key={item} data-option-label={label} aria-pressed={active} aria-label={`选项 ${label}${group.judgement || group.showOptionText ? ` ${option.label}` : ''}${stateLabel}`} className={`answer-chip ${group.showOptionText ? 'labeled-option' : ''} ${group.judgement ? 'judgement-chip' : ''} ${active ? 'active' : ''} ${isAnswer ? 'answer' : ''} ${isMissed ? 'missed' : ''} ${isWrong ? 'wrong' : ''}`} onClick={() => onSelect(index, item)} disabled={submitted}>{group.showOptionText ? <><b>{label}</b><span>{option.label}</span></> : group.judgement ? `${label} · ${option.label}` : label}{order && <sup className="rank-order">{order}</sup>}</button>
  }
  return (
    <div data-stem-index={index} data-keyboard-active={keyboardActive} tabIndex={0} aria-label={`小题 ${index + 1}`} className={`stem-row ${fullTextOptions ? 'test-text-stem' : ''} ${compact ? 'compact-stem' : ''} ${fill || selfReview ? 'written-stem' : ''} ${stem.image ? 'image-stem' : ''} ${group.dailySelftest ? 'daily-fill-stem' : ''} ${choiceCategories.length ? 'has-choice-categories' : ''} ${submitted && !unresolved ? (correct ? 'is-correct' : 'is-wrong') : ''}`}>
      <div className="stem-main"><span className="stem-number">{String(sourceStemNumber(group, stem, index)).padStart(2, '0')}</span><div className="stem-copy">{stem.image && <figure className="stem-figure"><img src={assetPath(stem.image)} alt={stem.imageAlt || '心电图题干'} /></figure>}{group.dailySelftest && stem.image ? <details className="daily-prompt-zoom"><summary>放大题干（可左右滑动）</summary><div><img src={assetPath(stem.image)} alt={stem.imageAlt || '填空题原文'} loading="lazy" /></div></details> : null}{stem.sharedText ? <div className="shared-stem-box"><strong>病例资料</strong><p>{stem.sharedText}</p></div> : null}{stem.text ? <div className="stem-heading"><p>{stem.text}</p><span className={`answer-mode ${(multi || fill) ? 'is-multi' : ''}`}>{selfReview ? '自评' : unresolved ? unresolvedLabel : (fill ? '填空' : (ordered ? '排序' : (multi ? '多选' : stem.answerMode === '判断' ? '判断' : '单选')))}</span></div> : <div className="stem-image-heading"><span className={`answer-mode ${(multi || fill) ? 'is-multi' : ''}`}>{selfReview ? '自评' : unresolved ? unresolvedLabel : (fill ? '填空' : (ordered ? '排序' : (multi ? '多选' : stem.answerMode === '判断' ? '判断' : '单选')))}</span></div>}</div></div>
      {selfReview ? <div className="review-draft"><label>我的思路<textarea aria-label={`小题${index + 1}作答草稿`} value={selection[0] || ''} onChange={event => onFill(index, 0, event.target.value)} disabled={submitted} placeholder="先写自己的思路或在纸上画图后记下说明，再保存查看参考要点…" rows={5} /></label><small>草稿自动保存在当前浏览器；本题不自动判分。</small></div> : fill
        ? <div className="fill-answers">{answer.map((_, blankIndex) => <label key={blankIndex}>{group.dailySelftest ? <span>空{blankIndex + 1}</span> : null}<input placeholder={group.dailySelftest ? `第${blankIndex + 1}空` : undefined} value={selection[blankIndex] || ''} onChange={(event) => onFill(index, blankIndex, event.target.value)} disabled={submitted} inputMode={stem.inputMode || 'text'} aria-label={`${stem.text}第${blankIndex + 1}空${stem.blankLabels?.[blankIndex] ? `，${stem.blankLabels[blankIndex]}` : ''}`} /></label>)}</div>
        : (choiceCategories.length
          ? <div className={`answer-choice-category-list ${group.stackedOptionCategories ? 'stacked-choice-categories' : ''} ${group.showOptionText ? 'text-option-categories' : ''}`}>{choiceCategories.map((category) => {
            const options = choiceOptions.filter((option) => option.category === category)
            return <div className={`answer-choice-category ${options.length > 10 ? 'wide-choice-category' : ''}`} style={{ '--category-count': options.length }} key={category}>
              <span>{category}</span>
              {group.showOptionText ? <div className="labeled-category-choices">{options.map(renderChoiceButton)}</div> : <BalancedAnswerChoices count={options.length} className="category-choices">{options.map(renderChoiceButton)}</BalancedAnswerChoices>}
            </div>
          })}</div>
          : fullTextOptions
            ? <div className="test-text-options">{choiceOptions.map(renderChoiceButton)}</div>
            : <BalancedAnswerChoices count={choiceOptions.length} judgement={group.judgement}>{choiceOptions.map(renderChoiceButton)}</BalancedAnswerChoices>)}
      {submitted && <div className={`result-line ${unresolved ? 'pending' : (correct ? 'ok' : 'bad')}`}><Icon name={unresolved ? 'file' : (correct ? 'check' : 'alert')} size={15} />{selfReview ? '草稿已保存 · 对照下方参考要点自评' : unresolved ? unresolvedResult : (correct ? '正确' : `${group.answerSourceLabel || '讲义答案'}：${answerDisplay}`)}{missed && <span className="missed-legend">橙色 = 漏选</span>}</div>}
      {submitted ? <QuestionStudyNotes stem={stem} /> : null}
    </div>
  )
}

function Explanation({ text }) {
  return explanationBlocks(text).map((block, index) => {
    if (block.text !== undefined) return <p key={index}>{block.text}</p>
    const { header, rows } = block
    const detailed = header.length >= 3 && rows.some(row => row.some(cell => cell.length > 30))
    return (
      <table key={index} className={detailed ? 'explanation-table detailed' : 'explanation-table'} data-columns={header.length}>
        <thead>
          <tr>{header.map((label, column) => <th scope="col" key={column}>{label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(([label, ...values], row) => (
            <tr key={row}>
              <th scope="row" data-label={header[0]}>{label}</th>
              {values.map((value, column) => <td key={column} data-label={header[column + 1]}>{value}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    )
  })
}

function QuestionStudyNotes({ stem }) {
  const connections = stem.knowledgeConnections || []
  const references = stem.explanationReferences || []
  if (!stem.explanation && !connections.length) return null
  return <section className="question-study-notes" aria-label="解析与知识点串联">
    {stem.reviewFocus && <div className="review-focus"><h3>晚课重点</h3><p>{stem.reviewFocus}</p></div>}
    {stem.explanation ? <div className="question-explanation"><h3>{stem.explanationHeading || '解析'}</h3><Explanation text={stem.explanation} /></div> : null}
    {connections.length ? <div className="question-connections"><h3>知识点串联</h3><ul>{connections.map((connection, index) => <li key={index}>{connection}</li>)}</ul></div> : null}
    {references.length ? <div className="question-connections"><h3>核对依据</h3><ul>{references.map((reference) => <li key={reference.url}><a href={reference.url} target="_blank" rel="noopener noreferrer">{reference.title}</a></li>)}</ul></div> : null}
  </section>
}

function PoliticsEvidence({ group, submitted, mobileEvidence, evidenceCollapsed, setEvidenceCollapsed, setMobileEvidence, setShowLectureEvidence }) {
  const [reveal, setReveal] = useState(false)
  useEffect(() => setReveal(false), [group.id])
  if (group.techniqueHomework || group.bookSelftest) return <aside className={`evidence-panel ${mobileEvidence ? 'mobile-visible' : ''} ${evidenceCollapsed ? 'is-collapsed' : ''}`}>
    <div className="evidence-rail"><button className="evidence-toggle" onClick={() => setEvidenceCollapsed(false)} aria-label="展开讲义栏"><Icon name="left" size={17} /></button><span className="evidence-rail-label">作业依据</span></div>
    <div className="evidence-panel-content">
      <div className="evidence-section"><div className="evidence-title"><span className="evidence-icon"><Icon name="file" size={18} /></span><div><h2>{group.bookSelftest ? '自测依据' : '作业依据'}</h2><p>{group.lectureEvidence.pageLabel}</p></div><button className="evidence-toggle desktop-evidence-toggle" onClick={() => setEvidenceCollapsed(true)} aria-label="收起讲义栏"><Icon name="right" size={17} /></button><button className="panel-close mobile-panel-close" onClick={() => setMobileEvidence(false)} aria-label="关闭讲义"><Icon name="close" size={16} /></button></div>
        <div className="politics-source-note"><strong>{group.unit} · {group.kindLabel}</strong><p>{group.studyNotice}</p><p>{group.dailySelftest ? `Day${group.day} · 本组 ${group.stems.length} 个小题 · 参考答案待补` : <>参考《{group.answerDocumentLabel || '技巧班课后作业答案'}》PDF 第 {group.answerPageRange || group.answerPdfPage} 页 · 本组 {group.stems.length} 个小题</>}</p><button className="ghost-button" onClick={() => setReveal(value => !value)}>{reveal ? '收起原题' : group.bookSelftest ? '查看本组自测原题' : '查看本组作业原题'}</button></div>
      </div>
      {reveal ? <div className="evidence-section lecture-proof"><div className="lecture-proof-heading"><strong>{group.lectureEvidence.title}</strong><p>原页题号保留在图片中，点击放大核对。</p></div><button className="lecture-proof-image" onClick={() => setShowLectureEvidence(true)} aria-label={`放大查看${group.lectureEvidence.title}`}><img src={assetPath(group.lectureEvidence.image)} alt={group.lectureEvidence.title} /><span><Icon name="eye" size={16} />放大查看</span></button></div> : null}
    </div>
  </aside>
  return <aside className={`evidence-panel ${mobileEvidence ? 'mobile-visible' : ''} ${evidenceCollapsed ? 'is-collapsed' : ''}`}>
    <div className="evidence-rail"><button className="evidence-toggle" onClick={() => setEvidenceCollapsed(false)} aria-label="展开讲义栏"><Icon name="left" size={17} /></button><span className="evidence-rail-label">手册依据</span></div>
    <div className="evidence-panel-content">
      <div className="evidence-section"><div className="evidence-title"><span className="evidence-icon"><Icon name="file" size={18} /></span><div><h2>手册依据</h2><p>{group.originalMatching ? group.lectureEvidence.pageLabel : '书内第 3—4 页 · PDF 第 7—8 页'}</p></div><button className="evidence-toggle desktop-evidence-toggle" onClick={() => setEvidenceCollapsed(true)} aria-label="收起讲义栏"><Icon name="right" size={17} /></button><button className="panel-close mobile-panel-close" onClick={() => setMobileEvidence(false)} aria-label="关闭讲义"><Icon name="close" size={16} /></button></div>
      <div className="politics-source-note"><strong>{group.originalMatching ? `${group.unit} · ${group.sourceRange}` : '专题一 · 13 项考点'}</strong><p>{group.originalMatching ? (group.pendingAnswers ? '原书连线题的题干与选项已按原顺序录入。A、B…依次对应原①、②…；未填写参考答案，当前只保存选择。' : `A、B…依次对应原①、②…；已按《自测答案》第 ${group.answerPdfPage} 页核对，提交后显示对错和参考选项。`) : '题目由手册表格改编。先独立匹配，提交后核对；每题选项独立，可以重复使用。'}</p><p>{group.originalMatching ? `原第 ${group.sourceQuestion} 大题 · ${group.stems.length} 个小题 · ${group.pendingAnswers ? '待补答案' : '已配参考答案'}` : '正向匹配 → 反向匹配 → 易混辨析'}</p><button className="ghost-button" onClick={() => setReveal((value) => !value)}>{reveal ? '收起原文' : group.originalMatching ? '查看连线原题' : submitted ? '查看原文依据' : '提前查看原文（含答案）'}</button></div></div>
      {reveal ? <div className="evidence-section lecture-proof"><div className="lecture-proof-heading"><strong>{group.lectureEvidence.title}</strong><p>{group.originalMatching ? '仅显示本组连线原题，点击放大核对。' : '仅显示专题一对应内容，点击放大。'}</p></div><button className="lecture-proof-image" onClick={() => setShowLectureEvidence(true)} aria-label={`放大查看${group.lectureEvidence.title}`}><img src={assetPath(group.lectureEvidence.image)} alt={group.lectureEvidence.title} /><span><Icon name="eye" size={16} />放大查看</span></button></div> : null}
    </div>
  </aside>
}

function LectureImages({ pages, onOpen }) {
  return pages.map((evidence) => (
    <div className="evidence-section lecture-proof" key={evidence.image}>
      <div className="lecture-proof-heading">
        <span>{evidence.questionNumbers?.length ? `第 ${evidence.questionNumbers.join('、')} 题对应讲义` : '对应讲义页'}{evidence.optionKeys?.length ? ` · 选项 ${evidence.optionKeys.join('、')}` : ''}</span>
        <strong>{evidence.title}</strong>
        <p>{evidence.knowledgePoints?.length ? `${evidence.knowledgePoints.join('；')}。点击图片放大查看。` : '本题组对应的讲义原页，可点击图片放大查看。'}</p>
      </div>
      <button className="lecture-proof-image" onClick={() => onOpen(evidence)} aria-label={`放大查看${evidence.title}`}>
        <img src={assetPath(evidence.image)} alt={`${evidence.title}原页`} loading="lazy" />
        <span><Icon name="eye" size={16} />点击放大查看讲义原页</span>
      </button>
    </div>
  ))
}

function EvidencePanel({ subject, content, group, page, sourceName, submitted, setShowSource, setShowLectureEvidence, mobileEvidence, setMobileEvidence, evidenceCollapsed, setEvidenceCollapsed }) {
  if (subject === 'politics') return <PoliticsEvidence {...{ group, submitted, mobileEvidence, evidenceCollapsed, setEvidenceCollapsed, setMobileEvidence, setShowLectureEvidence }} />
  const currentEvidence = group.lectureEvidence
  const evidencePages = group.lectureEvidencePages?.length ? group.lectureEvidencePages : (currentEvidence ? [currentEvidence] : [])
  if (group.topic === FOUR_FOCUS) {
    return <aside className={['evidence-panel', mobileEvidence && 'mobile-visible', evidenceCollapsed && 'is-collapsed'].filter(Boolean).join(' ')}>
      <div className="evidence-rail"><button className="evidence-toggle" onClick={() => setEvidenceCollapsed(false)} aria-label="展开讲义栏"><Icon name="left" size={17} /></button><span className="evidence-rail-label">复习笔记</span></div>
      <div className="evidence-panel-content">
        <div className="evidence-section focus-panel">
          <div className="evidence-title"><span className="evidence-icon"><Icon name="book" size={18} /></span><div><h2>复习笔记</h2><p>{group.sourceText}</p></div>
            <button className="evidence-toggle desktop-evidence-toggle" onClick={() => setEvidenceCollapsed(true)} aria-label="收起讲义栏"><Icon name="right" size={17} /></button>
            <button className="panel-close mobile-panel-close" onClick={() => setMobileEvidence(false)} aria-label="关闭讲义"><Icon name="close" size={16} /></button>
          </div>
          <div className="focus-source-note"><strong>{group.sourceSection}</strong>
            <p>{group.stems[0].reviewFocus ? '12 月 13 日晚课勾题' : '卷四全题复习（不含医学人文）'}</p>
            {submitted
              ? <p>笔记答案　<strong>{group.stems[0].answer.join('、')}</strong></p>
              : <p>提交后查看{group.stems[0].reviewFocus ? '晚课重点和' : ''}逐题解析。</p>}
          </div>
        </div>
        {group.lectureEvidenceNotice ? <p className="lecture-evidence-notice">{group.lectureEvidenceNotice}</p> : null}
        <LectureImages pages={evidencePages} onOpen={setShowLectureEvidence} />
      </div>
    </aside>
  }
  const lectureItems = group.lectureIds.map((id) => content.lectures.find((lecture) => lecture.id === id)).filter(Boolean)
  const collectionTitle = group.supplementOnly ? group.lectureEvidence?.sourceFile : content.meta.lectureCollectionTitle
  const lectureDescription = collectionTitle ?? (lectureItems.length ? `已关联 ${lectureItems.length} 份讲义` : '按章节关联讲义')
  const supplementDescription = group.questionAuthor
    ? '按考点归入现有章节 · 答案沿用原稿'
    : ['按考点归入讲义', group.supplementNotice ?? '答案尚未逐项复核'].filter(Boolean).join('；')
  const currentEvidenceLocation = currentEvidence?.pageLabel || (typeof currentEvidence?.page === 'number' ? `对应第 ${currentEvidence.page} 页` : (currentEvidence?.page ? `对应${currentEvidence.page}` : '已关联讲义'))
  return (
    <aside className={`evidence-panel ${mobileEvidence ? 'mobile-visible' : ''} ${evidenceCollapsed ? 'is-collapsed' : ''}`}>
      <div className="evidence-rail">
        <button className="evidence-toggle" onClick={() => setEvidenceCollapsed(false)} aria-label="展开讲义栏" aria-expanded="false" title="展开讲义栏"><Icon name="left" size={17} /></button>
        <span className="evidence-rail-icon"><Icon name="file" size={18} /></span>
        <span className="evidence-rail-label">讲义</span>
      </div>
      <div className="evidence-panel-content">
      <div className="evidence-section evidence-section-top"><div className="evidence-title"><span className="evidence-icon"><Icon name={group.supplement ? 'file' : 'check'} size={18} /></span><div><h2>{group.supplement && !currentEvidence ? '章节定位' : '讲义依据'}</h2><p>{group.supplement ? supplementDescription : lectureDescription}</p></div>{group.supplement ? null : <span className="verified-dot"><Icon name="check" size={13} /></span>}<button className="evidence-toggle desktop-evidence-toggle" onClick={() => setEvidenceCollapsed(true)} aria-label="收起讲义栏" aria-expanded="true" title="收起讲义栏"><Icon name="right" size={17} /></button><button className="panel-close mobile-panel-close" onClick={() => setMobileEvidence(false)} aria-label="关闭讲义"><Icon name="chevron" size={16} /></button></div>
        {lectureItems.slice(0, 4).map((lecture) => {
          const location = currentEvidence?.lectureId === lecture.id ? currentEvidenceLocation : (collectionTitle ? null : `共 ${lecture.pageCount} 页`)
          return <div className="lecture-item" key={lecture.id}><Icon name="file" size={18} /><div><strong>{lecture.title}</strong><span>第 {lecture.number} 讲{location ? ` · ${location}` : ''}</span></div><span className="relevance">对应</span></div>
        })}
        {collectionTitle ? null : <div className="all-lectures">查看全部 {content.meta.lectureCount} 份讲义 <Icon name="right" size={15} /></div>}
      </div>
      {group.lectureEvidenceNotice ? <p className="lecture-evidence-notice">{group.lectureEvidenceNotice}</p> : null}
      {group.lectureSummary?.length ? <div className="evidence-section lecture-summary"><div className="lecture-summary-heading"><span>讲义要点</span><strong>{group.title}</strong></div><ul>{group.lectureSummary.map((item, index) => <li key={index}>{item}</li>)}</ul></div> : null}
      <LectureImages pages={evidencePages} onOpen={setShowLectureEvidence} />
      {page?.image ? <div className="source-thumb"><img src={assetPath(page.image)} alt={`题库原题第 ${group.page} 页`} /><button onClick={() => setShowSource(true)}><Icon name="eye" size={16} /></button></div> : null}
      </div>
    </aside>
  )
}

function EmptyEvidence({ subjectConfig, evidenceCollapsed, setEvidenceCollapsed }) {
  return <aside className={`evidence-panel empty-evidence ${evidenceCollapsed ? 'is-collapsed' : ''}`}><div className="evidence-rail"><button className="evidence-toggle" onClick={() => setEvidenceCollapsed(false)} aria-label="展开讲义栏" aria-expanded="false" title="展开讲义栏"><Icon name="left" size={17} /></button><span className="evidence-rail-icon"><Icon name="file" size={18} /></span><span className="evidence-rail-label">讲义</span></div><div className="evidence-panel-content"><div className="evidence-section"><div className="evidence-title"><span className="evidence-icon"><Icon name="file" size={18} /></span><div><h2>暂无讲义匹配</h2><p>当前筛选没有题组</p></div><button className="evidence-toggle desktop-evidence-toggle" onClick={() => setEvidenceCollapsed(true)} aria-label="收起讲义栏" aria-expanded="true" title="收起讲义栏"><Icon name="right" size={17} /></button></div><div className="empty-evidence-body">切换章节或清除筛选后，这里会显示对应的{subjectConfig.label}讲义依据。</div></div></div></aside>
}

function SourceModal({ group, page, pages = [], sourceName, onClose }) {
  const sourcePages = group.sourcePages?.length
    ? group.sourcePages.map((number) => pages.find((item) => item.page === number && item.sourceKey === group.sourceKey)).filter(Boolean)
    : [page]
  const [pageIndex, setPageIndex] = useState(0)
  const current = sourcePages[pageIndex] || page
  return <div className="modal-backdrop" onClick={onClose}><div className="source-modal" role="dialog" aria-label="原题页" onClick={(event) => event.stopPropagation()}><div className="modal-header"><div><span>原题页</span><h2>{group.topic} · 第 {current.page} 页</h2>{sourcePages.length > 1 ? <label>本题跨页：<select aria-label="切换本题原文页" value={pageIndex} onChange={(event) => setPageIndex(Number(event.target.value))}>{sourcePages.map((item, index) => <option key={item.page} value={index}>第 {item.page} 页</option>)}</select></label> : null}</div><button className="icon-button" onClick={onClose} aria-label="关闭"><Icon name="close" size={20} /></button></div><div className="modal-image-wrap"><img src={assetPath(current.image)} alt={`原题页 ${current.page}`} /></div><div className="modal-footer"><span>图片来自“{sourceName}”</span><button className="primary-button" onClick={onClose}>返回题组 <Icon name="arrow" size={16} /></button></div></div></div>
}

function LectureEvidenceModal({ evidence: initialEvidence, pages = [], notice, onClose, contextLabel = '本题组对应的讲义原页' }) {
  const evidencePages = initialEvidence && !initialEvidence.image ? [] : (pages.length ? pages : (initialEvidence ? [initialEvidence] : []))
  const [pageIndex, setPageIndex] = useState(() => Math.max(0, evidencePages.findIndex(page => page.image === initialEvidence?.image)))
  const [zoom, setZoom] = useState(1)
  const evidence = evidencePages[pageIndex] || initialEvidence
  const dialogRef = useRef(null)
  const imageWrapRef = useRef(null)
  useEffect(() => {
    setZoom(1)
    imageWrapRef.current?.scrollTo(0, 0)
  }, [pageIndex])
  useEffect(() => {
    const previousFocus = document.activeElement
    dialogRef.current?.focus({ preventScroll: true })
    return () => {
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
    }
  }, [])

  function keepFocusInDialog(event) {
    if (event.key !== 'Tab') return
    const buttons = [...dialogRef.current.querySelectorAll('button:not(:disabled), select:not(:disabled)')]
    const first = buttons[0]
    const last = buttons[buttons.length - 1]
    if (event.shiftKey && [first, dialogRef.current].includes(document.activeElement)) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  return <div className="modal-backdrop lecture-modal-backdrop" onClick={onClose}><div ref={dialogRef} tabIndex={-1} className="source-modal" role="dialog" aria-modal="true" aria-label="对应讲义页" onKeyDown={keepFocusInDialog} onClick={(event) => event.stopPropagation()}><div className="modal-header"><div><span>{evidence?.sourceFile || '对应讲义页'}</span><h2>{evidence?.title || '暂无对应讲义原页'}</h2>{notice ? <p className="lecture-evidence-notice">{notice}</p> : null}{evidencePages.length > 1 ? <label className="lecture-page-picker">相关讲义（{evidencePages.length}页）：<select aria-label="切换相关讲义页" value={pageIndex} onChange={event => setPageIndex(Number(event.target.value))}>{evidencePages.map((page, index) => <option key={page.image} value={index}>{page.title}</option>)}</select></label> : null}{evidence?.image ? <div className="lecture-image-controls"><button type="button" className="ghost-button" aria-label="缩小讲义图片" disabled={zoom === 1} onClick={() => setZoom(value => Math.max(1, value - 0.5))}>缩小</button><span aria-live="polite">{zoom === 1 ? '适合宽度' : `${Math.round(zoom * 100)}%`}</span><button type="button" className="ghost-button" aria-label="放大讲义图片" disabled={zoom === 5} onClick={() => setZoom(value => Math.min(5, value + 0.5))}>放大</button>{zoom > 1 ? <span className="lecture-zoom-hint">可左右、上下滑动</span> : null}</div> : null}</div><button className="icon-button" onClick={onClose} aria-label="关闭讲义原页"><Icon name="close" size={20} /></button></div><div ref={imageWrapRef} className="modal-image-wrap lecture-modal-image">{evidence?.image ? <img src={assetPath(evidence.image)} alt={`${evidence.title}原页`} style={zoom > 1 ? { width: `${zoom * 100}%`, maxWidth: 'none' } : undefined} /> : <p>本题暂未关联讲义原页。</p>}</div><div className="modal-footer"><span>{contextLabel} · Shift（⇧）开关讲义 / Esc 关闭</span><button className="primary-button" onClick={onClose}>返回题组 <Icon name="arrow" size={16} /></button></div></div></div>
}

export default App
