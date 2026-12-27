# ユースケースの書き方

システムを使って行う、ひとまとまりのこと。システムの境界。

## 書くこと

- 名前は「〜を〜する」。例：`注文を検索する`
- `screens`：人が使うなら、画面と使う人
- `events`：外部システムとやり取りするなら、イベントと相手
- `timers`：決まった時刻に動くなら、その時刻
- `information`：扱う情報と、その操作（`作成` `参照` `更新` `削除`）
- `conditions`：従う業務の決まり
- `requirements`：応える要求

## 決まり

- ID は `usecases:<ファイル名>`。ほかの文書やコードからは、この ID かファイルへのリンクで指す
- 1 回の操作で終わる、意味のあるまとまりにする。「ボタンを押す」は細かすぎ、「受注を管理する」は大きすぎる
- 状態を変えるユースケースは、`states/` の `transitions` から指す
- 扱う情報が無い、どの BUC からも使われていない、のどちらも警告になる
- 画面の細かい動き、API、表の項目は書かない

## 例

`usecases/register-order.mdx`

```yaml
title: 注文を登録する
status: 仮
requirements: [accept-order-quickly]
screens:
  - { name: 注文登録, actor: operator }
events:
  - { name: 在庫の引き当て, externalSystem: warehouse }
information:
  - { ref: order, access: [作成] }
  - { ref: customer, access: [参照] }
conditions: [credit-limit]
```
