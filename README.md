# えいとのひらがな探検

幼児向けのひらがな学習アプリです。HTML・CSS・JavaScript だけで動き、サーバー・ログイン・外部API・課金は一切ありません。学習記録はその端末の中（localStorage）だけに保存されます。

## できること

| 画面 | 内容 |
|---|---|
| もじ カード | 清音46文字を大きく表示＋音声。タップ・左右スワイプ・自動再生（0.5〜5秒。声が言い終わるまでは次へ進まない）・50音順／ランダム |
| え と ことば | 文字・絵・ことばを結びつける（1文字につきことば2つ）。文字／絵の表示・非表示を切り替え可能 |
| きいて タッチ | 音を聞いて文字を選ぶ。2〜4択（自動調整）、配置は毎回ランダム、不正解のときはやさしく再回答をうながす |
| そっくり もじ | ね／れ／わ、は／ほ など形が似た文字を見分ける練習 |
| みぢかな ことば | えいと・ぱぱ・まま・しんかんせん など。保護者が追加・編集でき、写真も登録できる |
| なかま ずかん | 星の数で動物・乗り物が仲間になる（50種類、末尾に足せばいくらでも増やせる）＋トロフィー21種 |
| 保護者メニュー | 計算問題のゲートつき。ヒートマップ、苦手ランキング、文字別の記録、学習範囲、設定、ことば、バックアップ |

### 正解したときの演出
紙吹雪・飛び散る星・光・ジャンプするキャラクター（オリジナルの「ぽっけ」）・オリジナルのファンファーレ（Web Audioで合成）・星がカウンターへ飛ぶ演出・正解ボタンが弾む。褒め言葉は6種類からランダム。

- 3問連続：虹＋豪華なファンファーレ
- 5問連続：光線＋星の雨＋大きなキャラクター
- 10問連続：トロフィー＋花火
- なかま解放：シルエット → 登場の特別演出

連続が途切れても星やなかまは減りません。強さ（なし／ひかえめ／ふつう／はなやか）・長さ・音量は保護者メニューで変えられます。

### 個別最適化（AIは使わない）
`js/learner.js` に実装しています。

- 文字ごとの記録：出題回数、初回正解数、不正解数、ヒント回数、正答率、回答時間（平均・前回）、連続正解数、最終学習日、復習段階
- 習熟度は4段階：未学習／練習中／苦手／習得済み（習得済みになるには、1分後・10分後・1日後の復習にも正解することが必要）
- 間隔反復（Leitner方式）：1分 → 10分 → 1日 → 3日 → 7日 → 14日 → 30日
- 出題：苦手な文字や復習の時期が来た文字を優先。間違えた文字は2問後にもう一度出す。直前に間違えたときや、得意でない文字が3問続いたときは得意な文字を出す（4問に1問以上は得意な文字になる）
- 難易度：選択肢の数はその文字の習熟度と最近の調子に合わせて2〜4択。苦手な文字では形の似た選択肢を避け、得意な文字では似た文字を混ぜる

## ファイル構成

```
index.html            入口
css/app.css           デザイン
js/data.js            文字・ことば・図鑑・トロフィー（拡張はここに追加）
js/learner.js         記録・習熟度・間隔反復・出題・選択肢
js/store.js           保存・旧版データの移行・バックアップ/復元
js/audio.js           同梱音声の再生・端末の読み上げ（予備）・効果音（Safari対策込み）
voice/                VOICEVOX で事前に作った音声（声ごとのフォルダ、MP3 48kbps モノラル）
js/celebrate.js       正解演出
js/mascot.js          キャラクター（SVG）
js/app.js             画面と操作
fonts/                Klee One（教科書体風・ひらがな/カタカナだけの軽量版 38KB, SIL OFL 1.1）
sw.js, manifest.webmanifest, icons/   ホーム画面に追加・オフライン用
tests/                自動テスト
tools/serve.js        確認用のローカルサーバー
tools/voice/          音声の作成スクリプト（VOICEVOX ENGINE + ffmpeg）
eito-hiragana.html    旧版のURLから新版へ転送するページ
```

前のバージョン（eito-hiragana.html）の記録は、同じURLで開けば自動で引きつがれます。

## パソコンで確認する

```
node tools/serve.js
```
表示された `http://localhost:8080/` を開きます。同じWi-FiのiPadからは、あわせて表示される `http://192.168.x.x:8080/` で開けます。

## テスト

```
node tests/learner.test.js          # 出題アルゴリズム・記録・保存・音声カタログ（32件）
node tools/serve.js 8080 eito-app & # 別ウィンドウでも可（GitHub Pages と同じサブディレクトリ）
BASE=http://localhost:8080/eito-app/ node tests/e2e.js   # 全画面・音声・テンポを自動確認（102件、スクショ付き）
node tests/pwa-check.js http://localhost:8080/eito-app/  # オフライン・キャッシュ・音声（27件）
node tests/update-check.js <旧版のフォルダ>              # 更新しても記録・図鑑・設定が残るか
```

## GitHub Pages で無料公開する

1. https://github.com でアカウントを作る（無料）
2. 右上の「＋」→「New repository」→ 名前を `eito-hiragana` などにして作成（Public）
3. このフォルダを送る：
   ```
   cd c:\dev\eito-app
   git init
   git add .
   git commit -m "えいとのひらがな探検"
   git branch -M main
   git remote add origin https://github.com/<ユーザー名>/eito-hiragana.git
   git push -u origin main
   ```
   （コマンドを使わない場合は、リポジトリ画面の「uploading an existing file」からフォルダの中身をドラッグ＆ドロップでもOK）
4. リポジトリの「Settings」→「Pages」→ Source を「Deploy from a branch」、Branch を `main` / `/(root)` にして Save
5. 1〜2分後に `https://<ユーザー名>.github.io/eito-hiragana/` で公開されます

※ Public リポジトリはURLを知っていれば誰でも見られます。アプリ内に個人情報は含まれません（学習記録や写真は各端末の中にだけ保存され、GitHubには送られません）。気になる場合は `js/data.js` の初期ことばや `childName` の初期値を変更してください。

### iPad / iPhone で使う
1. Safari で公開URLを開く
2. 共有ボタン →「ホーム画面に追加」
3. ホーム画面のアイコンから起動（全画面・オフラインで動きます）

**重要：** Safari は「ホーム画面に追加していないサイト」のデータを7日間使わないと消すことがあります。必ずホーム画面から起動し、ときどき「保護者メニュー → データ → バックアップを保存」をしてください。

### 更新したとき
ファイルを直して push し、`sw.js` の `VERSION` を変えてください。iPad では次に開いたとき裏で新しい版を取得し、ホーム画面に戻ったときに自動で切り替わります。
音声はファイル名が内容のハッシュなので、作り直すと別ファイルになり、古い音声は更新時にキャッシュから削除されます。

## 音が出ないとき
- 最初に一度画面をタッチすると音が出るようになります（Safariの仕様）
- iPhoneのマナーモード：保護者メニュー →「マナーモードでも音を出す」（iOS 16.4以降）
- 声は「保護者メニュー → 設定 → 学習の声／褒めの声」で選べます。「端末の読み上げ」を選ぶと iPad 標準の声になります
- 保護者が追加したことばは同梱音声がないため、端末の読み上げで話します（iPadの「設定 → アクセシビリティ → 読み上げコンテンツ → 声 → 日本語」で「Kyoko（拡張）」などを追加すると自然になります）

## 音声について（クレジット）

アプリの声は、無料の音声合成ソフト [VOICEVOX](https://voicevox.hiroshiba.jp/) で事前に作成し、アプリに同梱しています（有料APIなし・維持費0円・オフライン再生可）。

- 学習の声：VOICEVOX:四国めたん（既定）／ VOICEVOX:春日部つむぎ ／ VOICEVOX:No.7
- 褒めの声：VOICEVOX:WhiteCUL（既定）／ VOICEVOX:満別花丸

各キャラクターの利用規約に従い、非商用で利用し、クレジットを表記しています（アプリ内では「保護者メニュー → 設定」と「データ」タブにも表示）。
[VOICEVOX 利用規約](https://voicevox.hiroshiba.jp/term/) ・
[四国めたん](https://zunko.jp/con_ongen_kiyaku.html) ・
[春日部つむぎ](https://tsumugi-official.studio.site/rule) ・
[No.7](https://voiceseven.com/#j0200) ・
[WhiteCUL](https://www.whitecul.com/guideline) ・
[満別花丸](https://100hanamaru.wixsite.com/manbetsu-hanamaru/rule)

### 音声を作り直す・声を増やす
1. [VOICEVOX ENGINE](https://github.com/VOICEVOX/voicevox_engine/releases) と [ffmpeg](https://ffmpeg.org/) を用意し、エンジンを起動（http://127.0.0.1:50021）
2. 実行（先頭がそれぞれの既定の声）：
   ```
   FFMPEG=ffmpeg のパス node tools/voice/generate.js --learn "四国めたん/ノーマル,春日部つむぎ/ノーマル,No.7/読み聞かせ" --cheer "WhiteCUL/たのしい,満別花丸/元気"
   ```
3. 褒め音声は2秒、連続正解は3秒を超えると少し速く読み直して収めます。ことば・褒め言葉は `js/data.js` を直してから作り直してください
4. 新しい声を加えるときは、その声の利用規約を確認し、README のクレジットも更新してください

## 拡張のしかた
- **図鑑の仲間を増やす：** `js/data.js` の `COLLECTION_SRC` の末尾に `['id', '絵文字', 'なまえ', 'animal']` を足すだけ（必要な星は自動計算）
- **カタカナ・数字などの追加：** `PACKS` に `hiragana` と同じ形のパック（items / rows / grid / similar）を追加し、`app.js` で `PACK` を切り替える。学習記録はパックごと（`state.stats.<パックID>`）に分かれる設計です
