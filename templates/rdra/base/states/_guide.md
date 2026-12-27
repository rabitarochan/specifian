# 状態の書き方

情報がたどる状態と、状態を変えるユースケース。

## 書くこと

- 1 つの状態モデルに 1 ファイル（注文の状態、請求の状態など）
- `states`：取りうる状態と意味
- `transitions`：どの状態からどの状態へ、どのユースケースで変わるか
  - `from` を省くと、最初の状態になるとき。`to` を省くと、終わるとき
  - このシステムのユースケースで変わらないなら、`usecase` の代わりに `trigger` にきっかけを書く

## 決まり

- 業務で呼び名がある状態だけを書く。「読み込み中」のような画面の都合は書かない
- `from` と `to` は、`states` に書いた名前と同じにする。違うとエラーになる
- 情報か条件から指す。どちらからも指されていないと警告になる

## 例

`states/order-status.mdx`

```yaml
title: 注文の状態
status: 仮
context: 受注
states:
  - { name: 未出荷, description: 受け付けたが、まだ送っていない }
  - { name: 出荷済み }
transitions:
  - { to: 未出荷, usecase: register-order }
  - { from: 未出荷, to: 出荷済み, usecase: ship-order }
```
