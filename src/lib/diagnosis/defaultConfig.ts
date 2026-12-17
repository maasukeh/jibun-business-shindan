import type { DiagnosisConfig, QuestionOption } from "./types";

// 仕様書どおりの初期設定（診断バージョン v1）。
// 管理画面で編集すると新しいバージョンとして保存され、この初期値は変わらない。

const commonOptions: QuestionOption[] = [
  { value: 0, label: "まだできていない", score: 0 },
  { value: 1, label: "少し取り組んでいる", score: 1 },
  { value: 2, label: "ある程度できている", score: 2 },
  { value: 3, label: "だいたいできている", score: 3 },
  { value: 4, label: "安定して実践できている", score: 4 },
];

const common = (id: string, text: string) => ({
  id,
  text,
  options: commonOptions.map((o) => ({ ...o })),
  published: true,
});

export const DEFAULT_CONFIG: DiagnosisConfig = {
  questions: [
    {
      id: "q1",
      text: "現在の自分ビジネスの状況を教えてください。",
      published: true,
      options: [
        { value: 0, label: "これから始めたい", score: 0 },
        { value: 1, label: "準備中・まだ販売していない", score: 1 },
        { value: 2, label: "すでに販売している", score: 2 },
        { value: 3, label: "継続的に販売している", score: 3 },
        { value: 4, label: "事業の拡大に取り組んでいる", score: 4 },
      ],
    },
    {
      id: "q2",
      text: "現在の平均月間売上を教えてください。",
      published: true,
      options: [
        { value: 0, label: "まだ売上がない", score: 0 },
        { value: 1, label: "3万円未満", score: 1 },
        { value: 2, label: "3万円以上15万円未満", score: 2 },
        { value: 3, label: "15万円以上80万円未満", score: 3 },
        { value: 4, label: "80万円以上", score: 4 },
      ],
    },
    {
      id: "q3",
      text: "現在販売している主力商品の価格は？",
      published: true,
      options: [
        { value: 0, label: "まだ商品がない", score: 0 },
        { value: 1, label: "1万円未満", score: 1 },
        { value: 2, label: "1万円以上10万円未満", score: 2 },
        { value: 3, label: "10万円以上30万円未満", score: 3 },
        { value: 4, label: "30万円以上", score: 4 },
      ],
    },
    common("q4", "これまでの経験や強みを理解していますか？"),
    common("q5", "自分が誰のお役に立てるのか明確ですか？"),
    common("q6", "お客様の悩みと理想の未来を説明できますか？"),
    common("q7", "お客様が変化できる商品を設計できますか？"),
    common("q8", "商品価格に納得して案内できますか？"),
    common("q9", "新しいお客様と出会う方法を持っていますか？"),
    common("q10", "毎月継続して新規のお客様と出会えていますか？"),
    common("q11", "売り込むことへの不安があっても商品を案内できますか？"),
    common("q12", "結果が出なくても行動を続けられますか？"),
    common("q13", "行動を振り返り、改善できますか？"),
    common("q14", "売上・利益・必要な販売人数を把握していますか？"),
    common("q15", "AI・動画・予約・決済などを使った販売の仕組みがありますか？"),
  ],
  abilities: [
    {
      key: "self_understanding",
      name: "自己理解力",
      description: "自分の経験や強みを知り、誰のお役に立てるかを言葉にする力",
      questionIds: ["q4", "q5"],
    },
    {
      key: "product_design",
      name: "商品設計力",
      description: "お客様の悩みと理想の未来をつなぐ商品をつくる力",
      questionIds: ["q6", "q7"],
    },
    {
      key: "marketing",
      name: "集客力",
      description: "新しいお客様と継続して出会う力",
      questionIds: ["q9", "q10"],
    },
    {
      key: "sales",
      name: "セールス力",
      description: "価格に納得し、不安があっても商品を案内できる力",
      questionIds: ["q8", "q11"],
    },
    {
      key: "persistence",
      name: "行動継続力",
      description: "行動を続け、振り返って改善していく力",
      questionIds: ["q12", "q13"],
    },
    {
      key: "management",
      name: "経営・仕組み化力",
      description: "数字を把握し、販売の仕組みを整える力",
      questionIds: ["q14", "q15"],
    },
  ],
  rules: [
    {
      id: "stage1",
      stage: 1,
      description: "これから始める段階、または販売する商品がまだない段階と回答されています。",
      groups: [
        {
          mode: "any",
          conditions: [
            { type: "answer", questionId: "q1", op: "in", values: [0, 1] },
            { type: "answer", questionId: "q3", op: "eq", value: 0 },
          ],
        },
      ],
    },
    {
      id: "stage2",
      stage: 2,
      description: "販売している主力商品の価格が10万円未満と回答されています。",
      groups: [
        { mode: "all", conditions: [{ type: "answer", questionId: "q3", op: "in", values: [1, 2] }] },
      ],
    },
    {
      id: "stage3",
      stage: 3,
      description: "10万円以上の商品をお持ちで、平均月間売上が15万円未満と回答されています。",
      groups: [
        { mode: "all", conditions: [{ type: "answer", questionId: "q2", op: "in", values: [0, 1, 2] }] },
      ],
    },
    {
      id: "stage5",
      stage: 5,
      description:
        "平均月間売上80万円以上、主力商品30万円以上で、経営・仕組み化力が50点以上と回答されています。",
      groups: [
        {
          mode: "all",
          conditions: [
            { type: "answer", questionId: "q2", op: "eq", value: 4 },
            { type: "answer", questionId: "q3", op: "eq", value: 4 },
            { type: "ability", ability: "management", op: "gte", value: 50 },
          ],
        },
      ],
    },
  ],
  fallbackStage: 4,
  stages: [
    {
      stage: 1,
      name: "可能性発見ステージ",
      message:
        "あなたの過去は、誰かの未来になります。\n今は、自分の経験や強みを知り、誰かのお役に立つことから始める段階です。",
      actions: [
        "好きなこと、得意なことを書き出す",
        "過去の経験から誰かに伝えられることを探す",
        "小さな一歩を踏み出す",
      ],
      goal: "毎月3万円の売上を安定して作ることを目指します。",
      note: "目標は取り組みの目安であり、売上の達成を保証するものではありません。",
      showInstructors: true,
    },
    {
      stage: 2,
      name: "商品づくりステージ",
      message:
        "あなたの経験は、まだまだ価値に変えられます。\n新しい資格を取得する前に、今ある経験を商品にしてみましょう。",
      actions: [
        "誰のどんな悩みを解決できるか整理する",
        "お客様のA地点とB地点を明確にする",
        "販売価格10万円の商品を設計する",
      ],
      goal: "販売価格10万円の自分の商品と、商品説明資料を完成させます。",
      note: "「10万円」はあなたが作る商品の販売価格です。講座の受講料ではありません。",
      showInstructors: false,
    },
    {
      stage: 3,
      name: "売上安定ステージ",
      message:
        "あなたにはすでに商品や経験があります。\nこれからは、お客様との出会いを増やし、継続的に売上を作る仕組みを育てましょう。",
      actions: [
        "毎月の販売目標を決める",
        "新規顧客との出会いを習慣化する",
        "体験会から商品販売への流れを整理する",
      ],
      goal: "安定した売上を作るための行動を実践します。ビジネスマインド中級編では、毎月15万円の安定売上を目指します。",
      note: "目標は取り組みの目安であり、売上の達成を保証するものではありません。",
      showInstructors: false,
    },
    {
      stage: 4,
      name: "価値拡大ステージ",
      message:
        "今まで積み重ねてきた経験を活かし、お客様にさらに大きな変化を提供する段階です。",
      actions: [
        "お客様に提供できる変化を再定義する",
        "長期的なサポート商品を設計する",
        "集客と販売の一部を仕組み化する",
      ],
      goal: "販売価格30万円の商品と販売導線を完成させます。",
      note: "「30万円」はあなたが作る商品の販売価格です。講座の受講料ではありません。",
      showInstructors: false,
    },
    {
      stage: 5,
      name: "経営者成長ステージ",
      message:
        "自分一人の力で売上を作る段階から、人や仕組みを活用する経営者への成長を考える段階です。",
      actions: [
        "売上だけでなく利益と稼働時間を把握する",
        "集客、販売、運営の一部を仕組み化する",
        "事業の成長計画を作る",
      ],
      goal: "年収1,000万円を目指せる事業基盤を作ります。",
      note:
        "年収（個人の収入）と年間売上は異なります。収入の達成を保証するものではありません。個別相談で現在の事業や適性を確認したうえでご案内します。",
      showInstructors: false,
      extra: "募集人数：5名限定",
    },
  ],
  scoreBands: [
    { min: 0, max: 24, comment: "これから育てていける力です。" },
    { min: 25, max: 49, comment: "少しずつ成長している力です。" },
    { min: 50, max: 74, comment: "すでに身についてきている力です。" },
    { min: 75, max: 100, comment: "あなたの強みとして活かしていける力です。" },
  ],
  consistencyChecks: [
    {
      id: "start_but_sales",
      message: "「これから始めたい」と回答されていますが、月間売上が「ある」と回答されています。",
      conditions: [
        { type: "answer", questionId: "q1", op: "eq", value: 0 },
        { type: "answer", questionId: "q2", op: "gte", value: 1 },
      ],
      questionIds: ["q1", "q2"],
    },
    {
      id: "no_product_but_sales",
      message: "主力商品が「まだない」と回答されていますが、月間売上が「ある」と回答されています。",
      conditions: [
        { type: "answer", questionId: "q3", op: "eq", value: 0 },
        { type: "answer", questionId: "q2", op: "gte", value: 1 },
      ],
      questionIds: ["q2", "q3"],
    },
    {
      id: "selling_but_no_product",
      message: "「販売している」と回答されていますが、主力商品が「まだない」と回答されています。",
      conditions: [
        { type: "answer", questionId: "q1", op: "gte", value: 2 },
        { type: "answer", questionId: "q3", op: "eq", value: 0 },
      ],
      questionIds: ["q1", "q3"],
    },
    {
      id: "continuous_but_no_sales",
      message: "「継続的に販売している」以上と回答されていますが、月間売上が「まだない」と回答されています。",
      conditions: [
        { type: "answer", questionId: "q1", op: "gte", value: 3 },
        { type: "answer", questionId: "q2", op: "eq", value: 0 },
      ],
      questionIds: ["q1", "q2"],
    },
  ],
  strengthMinScore: 50,
  growthMaxScore: 74,
  scoreFloor: 20,
  strengthCount: 3,
  growthCount: 2,
};
