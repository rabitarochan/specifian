# BUCの書き方

ビジネスユースケース。業務の中で価値を届ける単位で、業務フローを持つ。

## 書くこと

- `business`：属する業務
- `value`：この流れで、誰が何を得るか
- `activities`：仕事の順に並べる。それぞれに、行う人（`actors`）と、使うユースケース（`usecases`）

## 決まり

- 同じ業務でも、関わる人や外部システムが違えば BUC を分ける
- アクティビティは「〜する」と書く。システムを使わない作業も書く。`usecases` が空なら手作業という意味になる
- 流れは上から下へ進む。分かれるときだけ `next` を書く。そこで終わるなら `next: []`
- 画面の操作手順までは書かない

## 例

`bucs/answer-order-inquiry.mdx`

```yaml
title: 注文の問い合わせに答える
status: 仮
business: order-management
value: 顧客が、注文の状況をその場で知る
activities:
  - name: 問い合わせを受ける
    actors: [operator]
  - name: 注文を調べる
    actors: [operator]
    usecases: [search-orders]
    next:
      - { to: 状況を伝える, when: 見つかった }
      - { to: 問い合わせを受ける, when: 情報が足りない }
  - name: 状況を伝える
    actors: [operator]
    next: []
```
