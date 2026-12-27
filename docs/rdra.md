# RDRA Template

[RDRA](https://www.rdra.jp/) (Relationship Driven Requirement Analysis) is a requirements method by Zenji Kanzaki
that describes a system through the relations between its elements. This template maps each element to one
spec. It is written in Japanese and is not an official RDRA distribution.

```bash
specifian init --template rdra --dir docs/rdra              # with samples
specifian init --template rdra --dir docs/rdra --no-samples
specifian validate --dir docs/rdra
specifian serve --dir docs/rdra
```

## Categories

| Category | RDRA element | Refers to |
|---|---|---|
| `requirements` | 要求（機能要求・非機能要求） | `actors` |
| `actors` | アクター | |
| `external-systems` | 外部システム | |
| `business` | 業務 | |
| `bucs` | BUC, with its アクティビティ | `business`, `actors`, `usecases` |
| `usecases` | UC, with its 画面, イベント and タイマー | `requirements`, `actors`, `external-systems`, `information`, `conditions` |
| `information` | 情報 | `information`, `states`, `variations` |
| `states` | 状態モデル, with its 状態 and 遷移 | `usecases` |
| `conditions` | 条件 | `variations`, `states` |
| `variations` | バリエーション | |

Relations are written once, on the side listed above, as the target's file name:

```yaml
title: 注文を検索する
status: 仮
screens:
  - { name: 注文検索, actor: operator }
information:
  - { ref: order, access: [参照] }
```

## What you get

- Diagrams generated from the front-matter: system context, business flow, use case, information model, state transitions.
- A use case × information matrix, and back-references on every page.
- `status` (`仮` or `確定`) on every element. The home page lists what nobody has confirmed yet.
- Warnings for gaps: a use case that handles no information, information no use case handles, and so on.
- Authoring guides per category (`_guide.md`), for people and for AI agents with or without MCP.

## Differences from the RDRA sheets

- アクティビティ, 画面, イベント, タイマー and 状態 have no file of their own; they live inside the element that owns them.
- `status`, `codeName`, `access`, and links from use cases to requirements are additions of this template.
