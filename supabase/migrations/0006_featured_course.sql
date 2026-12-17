-- 特集講座（結果画面で「あなたにおすすめの次のステップ」として大きく案内）の項目を追加し、
-- 「AI×まーちゃん式 10万円商品作成講座」を STAGE 2（商品づくりステージ）のおすすめとして登録する。
-- 何度実行しても安全（同じ名前の講座がすでにあれば追加しない）。既存の講座は変更しない。
alter table courses add column if not exists image_url text;
alter table courses add column if not exists next_step_title text;
alter table courses add column if not exists next_step_text text;
alter table courses add column if not exists catch_copy text;
alter table courses add column if not exists start_label text;
alter table courses add column if not exists learnings text;
alter table courses add column if not exists regular_price_text text;
alter table courses add column if not exists sale_price_label text;
alter table courses add column if not exists sale_price_text text;
alter table courses add column if not exists apply_label text;

insert into courses (
  name, description, fee_text, owner_name, recommend_stages, related_stages, apply_url,
  links_to_instructors, is_published, sort_order,
  next_step_title, next_step_text, catch_copy, start_label, learnings,
  regular_price_text, sale_price_label, sale_price_text, apply_label
)
select
  'AI×まーちゃん式 10万円商品作成講座',
  '知識を学ぶだけではなく、実践ワークを通じて自分の商品を具体化する講座です。' || chr(10) ||
  'やさしい自分ビジネスの教習所・中級編へ進む前の、商品づくりのステップとしてご案内しています。',
  '通常価格 66,000円／モニター価格 39,800円',
  '平野雅之',
  '{2}'::int[], '{}'::int[],
  'https://docs.google.com/forms/d/e/1FAIpQLSd6I7nAINl0NB1VeipsYN7U8RCZxB61rSy5v8zsfoLtttPDUg/viewform?usp=publish-editor',
  false, true, 0,
  'あなたにおすすめの次のステップ',
  'あなたはすでに、自分の商品を提供するための土台ができています。' || chr(10) || chr(10) ||
  '次のステップは、あなたの経験・知識・想いを、より深くお客様の役に立てる商品へと育てることです。' || chr(10) || chr(10) ||
  '「私に10万円の商品なんて作れるのかな？」' || chr(10) || chr(10) ||
  'そう思っていても大丈夫です。' || chr(10) || chr(10) ||
  'AIとまーちゃん式の商品づくりを組み合わせて、あなたらしい商品を一緒に考えていきましょう。',
  'あなたの経験が、誰かの未来を変える商品になる。',
  '2027年スタート！',
  '自分の経験や強みの棚卸し' || chr(10) ||
  '10万円の商品を作るための考え方' || chr(10) ||
  'お客様のA地点とB地点の設定' || chr(10) ||
  'AIを活用した商品コンセプトの作成' || chr(10) ||
  '商品づくりに役立つプロンプトの考え方' || chr(10) ||
  '自分の商品に自信を持つためのマインド' || chr(10) ||
  '10万円商品のカリキュラム設計',
  '66,000円',
  '今回のモニター価格',
  '39,800円',
  'モニター価格39,800円で申し込む'
where not exists (select 1 from courses where name = 'AI×まーちゃん式 10万円商品作成講座');
