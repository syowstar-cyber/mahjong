# mahjong

このリポはオープンソースではありません。利用条件は LICENSE を見てください。

麻雀の普段の会で使うページ一式（GitHub Pages・公開）。記念大会（店の貸し切り・ゲストあり）の一式は halu-cup リポにある。

| フォルダ | 中身 | 公開ページ |
|---|---|---|
| `kai/` | 普段の回（3麻・4麻）のキット。会ごとに設定を持つ（Halu杯＝`g/halu/`・Halu雀＝`g/halujan/`）。トップページ・点数入力ページ・道具・受け口。使い方は `kai/README.md` | Halu杯 https://syowstar-cyber.github.io/mahjong/kai/<br>Halu雀 https://syowstar-cyber.github.io/mahjong/kai/?g=halujan |
| `docs/` | 普段の回のキットの設計と決めごと（`普段の回_設計.md`）と、前日・当日・終わった後の手順（`普段の回_手順書.md`） | ― |

- 公開リポなので、参加者の名前・連絡先・金額・パスワードやキーをファイルに置かない。名前は受け口（Google Apps Script のスクリプト プロパティ）にだけ持つ。
- 検索エンジンよけは、各ページの `noindex` で行う。
- 説明の MD・受け口のコード・道具は、`_config.yml` で公開サイトに出さない。GitHub のリポでは誰でも読める。
- `robots.txt` は置かない。サイトの一番上（`syowstar-cyber.github.io/robots.txt`）にないと効かないため。
- `.work/`（試験の道具など）は git に入れない。
