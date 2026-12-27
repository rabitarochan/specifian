/**
 * RDRA の図と一覧。front-matter から作るので、図を別に描く必要はない。
 * 各 .mdx から import なしで使える。
 */
import * as React from 'react';
import { MermaidDiagram, SpecLink, useSpecs, useValidation } from 'specifian';

// ─── 共通 ────────────────────────────────────────────────────────────────────

type Data = Record<string, any>;
interface Spec {
  id: string;
  category: string;
  slug: string;
  title: string;
  data: Data;
  links: string[];
  isIndex: boolean;
}

/** front-matter の項目名と、指している先のカテゴリー */
const REF_CATEGORY: Record<string, string> = {
  requestedBy: 'actors',
  requirements: 'requirements',
  conditions: 'conditions',
  variations: 'variations',
  states: 'states',
  related: 'information',
};

const list = (value: any): any[] => (Array.isArray(value) ? value.filter(Boolean) : []);

function useModel() {
  const { specs } = useSpecs() as { specs: Spec[] };
  /** サイドバーと同じ、カテゴリーの並び順 */
  const order = (category: string): number =>
    specs.find((s) => s.isIndex && s.category === category)?.data.order ?? Number.MAX_VALUE;
  const elements = specs
    .filter((s) => !s.isIndex && s.slug !== '_template' && s.category !== '')
    .sort((a, b) => order(a.category) - order(b.category) || a.title.localeCompare(b.title));
  return {
    elements,
    of: (category: string) => elements.filter((s) => s.category === category),
    /** 名前。相手のファイルが無ければファイル名のまま */
    name: (category: string, slug: string) =>
      elements.find((s) => s.category === category && s.slug === slug)?.title ?? slug,
  };
}

/** Mermaid のラベル。記号で図が壊れないようにする */
const label = (text: any): string =>
  `"${String(text ?? '')
    .replace(/&/g, '#amp;')
    .replace(/"/g, '#quot;')
    .replace(/</g, '#lt;')
    .replace(/>/g, '#gt;')}"`;

/** 名前から、図の中で使う ID を順に割り当てる */
function idMaker() {
  const ids = new Map<string, string>();
  return (key: string): string => {
    if (!ids.has(key)) ids.set(key, `n${ids.size}`);
    return ids.get(key)!;
  };
}

const STYLES = [
  'classDef actor fill:#dbeafe,stroke:#2563eb,color:#1e3a8a',
  'classDef external fill:#cffafe,stroke:#0891b2,color:#164e63',
  'classDef usecase fill:#dcfce7,stroke:#16a34a,color:#14532d',
  'classDef boundary fill:#f8fafc,stroke:#64748b,color:#1e293b',
  'classDef activity fill:#fef3c7,stroke:#d97706,color:#78350f',
  'classDef information fill:#ccfbf1,stroke:#0d9488,color:#134e4a',
  'classDef state fill:#fee2e2,stroke:#dc2626,color:#7f1d1d',
  'classDef condition fill:#f3e8ff,stroke:#9333ea,color:#581c87',
  'classDef system fill:#1e293b,stroke:#1e293b,color:#ffffff',
];

function Flowchart({ direction, lines }: { direction: 'LR' | 'TD'; lines: string[] }) {
  return <MermaidDiagram code={[`flowchart ${direction}`, ...lines, ...STYLES].join('\n')} />;
}

/** 図の中の枠。lines に、枠の始まりと終わりで中身をはさんだものを足す */
function pushGroup(lines: string[], node: string, title: string, inner: string[]) {
  lines.push(
    `subgraph ${node}[${label(title)}]`,
    ...inner,
    'end',
    `style ${node} fill:#f8fafc,stroke:#cbd5e1,color:#334155`,
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p style={{ color: '#64748b' }}>{children}</p>;
}

/** 相手へのリンクを「、」でつなぐ */
function Refs({ category, slugs }: { category: string; slugs: any }) {
  const { name } = useModel();
  const items = list(slugs);
  if (items.length === 0) return <>—</>;
  return (
    <>
      {items.map((slug, i) => (
        <React.Fragment key={slug}>
          {i > 0 && '、'}
          <SpecLink to={`${category}:${slug}`}>{name(category, slug)}</SpecLink>
        </React.Fragment>
      ))}
    </>
  );
}

export function Status({ value }: { value?: string }) {
  const fixed = value === '確定';
  return (
    <span
      style={{
        padding: '1px 8px',
        borderRadius: 999,
        fontSize: 12,
        whiteSpace: 'nowrap',
        background: fixed ? '#dcfce7' : '#fef3c7',
        color: fixed ? '#14532d' : '#78350f',
      }}
    >
      {value ?? '仮'}
    </span>
  );
}

/** ページの先頭。確度と一文の説明 */
export function Lead({ data }: { data: Data }) {
  return (
    <p>
      <Status value={data.status} /> {data.description}
    </p>
  );
}

// ─── 一覧 ────────────────────────────────────────────────────────────────────

/** 1 マス分。文字、ほかの要素への参照、値の一覧のどれでも出せる */
function Cell({ field, value }: { field: string; value: any }) {
  if (REF_CATEGORY[field]) return <Refs category={REF_CATEGORY[field]} slugs={value} />;
  if (Array.isArray(value)) {
    return <>{list(value).map((v) => (typeof v === 'object' ? v.name : v)).join('、') || '—'}</>;
  }
  return <>{value || '—'}</>;
}

/** カテゴリーの要素の一覧。columns は「front-matter の項目名: 見出し」 */
export function ElementTable({
  category,
  columns = {},
}: {
  category: string;
  columns?: Record<string, string>;
}) {
  const rows = useModel().of(category);
  if (rows.length === 0) return <Empty>まだ何もない。</Empty>;
  return (
    <table>
      <thead>
        <tr>
          <th>名前</th>
          <th>説明</th>
          {Object.values(columns).map((c) => (
            <th key={c}>{c}</th>
          ))}
          <th>確度</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => (
          <tr key={s.id}>
            <td>
              <SpecLink to={s.id}>{s.title}</SpecLink>
            </td>
            <td>{s.data.description}</td>
            {Object.keys(columns).map((field) => (
              <td key={field}>
                <Cell field={field} value={s.data[field]} />
              </td>
            ))}
            <td>
              <Status value={s.data.status} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 情報や条件の、つながりと項目 */
export function Facts({ data }: { data: Data }) {
  const fields: Record<string, string> = {
    context: 'コンテキスト',
    codeName: 'コードでの名前',
    attributes: '主な項目',
    related: '関係する情報',
    states: '状態モデル',
    variations: 'バリエーション',
  };
  const shown = Object.keys(fields).filter((f) =>
    Array.isArray(data[f]) ? data[f].length > 0 : Boolean(data[f]),
  );
  if (shown.length === 0) return null;
  return (
    <table>
      <tbody>
        {shown.map((field) => (
          <tr key={field}>
            <th>{fields[field]}</th>
            <td>
              <Cell field={field} value={data[field]} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 名前と意味の表（バリエーションの値、状態） */
export function ValueTable({ values, heading = '値' }: { values: any; heading?: string }) {
  const rows = list(values);
  if (rows.length === 0) return <Empty>値がまだない。</Empty>;
  return (
    <table>
      <thead>
        <tr>
          <th>{heading}</th>
          <th>意味</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((v, i) => (
          <tr key={i}>
            <td>{v.name}</td>
            <td>{v.description}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** この要素を指している要素 */
export function Backlinks({ id }: { id: string }) {
  const from = useModel().elements.filter((s) => s.id !== id && s.links.includes(id));
  if (from.length === 0) return <Empty>まだどこからも指されていない。</Empty>;
  return (
    <ul>
      {from.map((s) => (
        <li key={s.id}>
          <CategoryName category={s.category} />：<SpecLink to={s.id}>{s.title}</SpecLink>
        </li>
      ))}
    </ul>
  );
}

function CategoryName({ category }: { category: string }) {
  const { specs } = useSpecs() as { specs: Spec[] };
  return <>{specs.find((s) => s.isIndex && s.category === category)?.data.name ?? category}</>;
}

/** 人がまだ確かめていない要素 */
export function Drafts() {
  const { elements } = useModel();
  const drafts = elements.filter((s) => s.data.status !== '確定');
  if (elements.length === 0) return <Empty>まだ何もない。</Empty>;
  if (drafts.length === 0) return <p>すべて確定している。</p>;
  const categories = [...new Set(drafts.map((s) => s.category))];
  return (
    <>
      <p>
        {elements.length} 件のうち {drafts.length} 件が仮。
      </p>
      <ul>
        {categories.map((c) => (
          <li key={c}>
            <CategoryName category={c} />：
            <Refs category={c} slugs={drafts.filter((s) => s.category === c).map((s) => s.slug)} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** specifian validate と同じ検査の結果 */
export function Gaps() {
  const { allIssues } = useValidation() as {
    allIssues: { specId: string; path: string; message: string; severity: string; rule: string }[];
  };
  const { elements } = useModel();
  if (allIssues.length === 0) return <p>見つかっていない。</p>;

  const text = (issue: (typeof allIssues)[number]): React.ReactNode => {
    if (issue.rule !== 'coverage') return `${issue.path} ${issue.message}`;
    return issue.path === '/' ? 'どこからも使われていない' : `${issue.path.slice(1)} が空`;
  };
  return (
    <ul>
      {allIssues.map((issue, i) => (
        <li key={i}>
          {issue.severity === 'error' ? '誤り' : '抜け'}：
          <SpecLink to={issue.specId}>
            {elements.find((s) => s.id === issue.specId)?.title ?? issue.specId}
          </SpecLink>
          　{text(issue)}
        </li>
      ))}
    </ul>
  );
}

// ─── 図 ──────────────────────────────────────────────────────────────────────

/** システムコンテキスト図：システムに関わる人と、外のシステム */
export function SystemContext() {
  const { of } = useModel();
  const actors = of('actors');
  const externals = of('external-systems');
  if (actors.length + externals.length === 0) return <Empty>アクターがまだない。</Empty>;

  const id = idMaker();
  const lines = [`system[${label('このシステム')}]:::system`];
  const draw = (items: Spec[], style: string, shape: [string, string], edge: (n: string) => string) => {
    for (const group of new Set(items.map((s) => s.data.group || ''))) {
      const nodes = items
        .filter((s) => (s.data.group || '') === group)
        .map((s) => `${id(s.id)}${shape[0]}${label(s.title)}${shape[1]}:::${style}`);
      if (group) pushGroup(lines, id(`${style}:${group}`), group, nodes);
      else lines.push(...nodes);
    }
    for (const s of items) lines.push(edge(id(s.id)));
  };
  draw(actors, 'actor', ['([', '])'], (n) => `${n} --- system`);
  draw(externals, 'external', ['[[', ']]'], (n) => `system --- ${n}`);
  return <Flowchart direction="LR" lines={lines} />;
}

/** 業務と BUC の一覧 */
export function BusinessMap() {
  const { of } = useModel();
  const businesses = of('business');
  const bucs = of('bucs');
  const orphans = bucs.filter((b) => !businesses.some((s) => s.slug === b.data.business));
  const rows: [Spec | null, Spec | null][] = [
    ...businesses.flatMap((s): [Spec | null, Spec | null][] => {
      const children = bucs.filter((b) => b.data.business === s.slug);
      return children.length > 0 ? children.map((b) => [s, b]) : [[s, null]];
    }),
    ...orphans.map((b): [Spec | null, Spec | null] => [null, b]),
  ];
  if (rows.length === 0) return <Empty>業務がまだない。</Empty>;
  return (
    <table>
      <thead>
        <tr>
          <th>業務</th>
          <th>ビジネスユースケース（BUC）</th>
          <th>届ける価値</th>
          <th>関わる人</th>
          <th>確度</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([business, buc], i) => (
          <tr key={i}>
            <td>{business ? <SpecLink to={business.id}>{business.title}</SpecLink> : '—'}</td>
            <td>{buc ? <SpecLink to={buc.id}>{buc.title}</SpecLink> : '—'}</td>
            <td>{buc?.data.value || '—'}</td>
            <td>
              <Refs
                category="actors"
                slugs={[...new Set(list(buc?.data.activities).flatMap((a) => list(a.actors)))]}
              />
            </td>
            <td>
              <Status value={(buc ?? business)?.data.status} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 業務フロー：アクティビティの順と、使うユースケース */
export function BucFlow({ data }: { data: Data }) {
  const { name } = useModel();
  const activities = list(data.activities);
  if (activities.length === 0) return <Empty>アクティビティがまだない。</Empty>;

  const id = idMaker();
  const lines: string[] = [];
  activities.forEach((a, i) => {
    const who = list(a.actors).map((s) => name('actors', s)).join('、');
    const text = label(a.name).slice(0, -1) + (who ? `<br/>（${label(who).slice(1, -1)}）` : '') + '"';
    lines.push(`${id(a.name)}[${text}]:::activity`);
    for (const uc of list(a.usecases)) {
      lines.push(`${id(`uc:${uc}`)}([${label(name('usecases', uc))}]):::usecase`);
      lines.push(`${id(a.name)} -.- ${id(`uc:${uc}`)}`);
    }
    if (Array.isArray(a.next)) {
      for (const n of list(a.next)) {
        if (!n.to) continue;
        lines.push(`${id(a.name)} -->${n.when ? `|${label(n.when)}|` : ''} ${id(n.to)}`);
      }
    } else if (activities[i + 1]) {
      lines.push(`${id(a.name)} --> ${id(activities[i + 1].name)}`);
    }
  });
  return (
    <>
      <p>
        業務：
        <Refs category="business" slugs={[data.business]} />
        <br />
        届ける価値：{data.value || '—'}
      </p>
      <Flowchart direction="TD" lines={lines} />
      <p>
        使うユースケース：
        <Refs category="usecases" slugs={[...new Set(activities.flatMap((a) => list(a.usecases)))]} />
      </p>
    </>
  );
}

/** ユースケースと、それにつながる人、外部システム、情報、条件 */
export function UsecaseDiagram({ title, data }: { title: string; data: Data }) {
  const { name } = useModel();
  const id = idMaker();
  const lines = [`uc([${label(title)}]):::usecase`];
  const boundary = (kind: string, text: string) => {
    const node = id(`${kind}:${text}`);
    lines.push(`${node}[${label(`${kind}：${text}`)}]:::boundary`, `${node} --- uc`);
    return node;
  };
  for (const s of list(data.screens)) {
    const node = boundary('画面', s.name);
    const actor = id(`actor:${s.actor}`);
    lines.push(`${actor}([${label(name('actors', s.actor))}]):::actor`, `${actor} --- ${node}`);
  }
  for (const e of list(data.events)) {
    const node = boundary('イベント', e.name);
    const external = id(`external:${e.externalSystem}`);
    lines.push(
      `${external}[[${label(name('external-systems', e.externalSystem))}]]:::external`,
      `${external} --- ${node}`,
    );
  }
  for (const t of list(data.timers)) boundary('タイマー', t.name);
  for (const i of list(data.information)) {
    const node = id(`information:${i.ref}`);
    const access = list(i.access).join('・');
    lines.push(
      `${node}[(${label(name('information', i.ref))})]:::information`,
      `uc ---${access ? `|${label(access)}|` : ''} ${node}`,
    );
  }
  for (const c of list(data.conditions)) {
    const node = id(`condition:${c}`);
    lines.push(`${node}{{${label(name('conditions', c))}}}:::condition`, `uc --- ${node}`);
  }
  return (
    <>
      <Flowchart direction="LR" lines={lines} />
      <p>
        応える要求：
        <Refs category="requirements" slugs={data.requirements} />
        <br />
        扱う情報：
        <Refs category="information" slugs={list(data.information).map((i) => i.ref)} />
        <br />
        従う条件：
        <Refs category="conditions" slugs={data.conditions} />
      </p>
    </>
  );
}

/** このユースケースが変える状態 */
export function UsecaseTransitions({ id }: { id: string }) {
  const rows = useModel()
    .of('states')
    .flatMap((s) =>
      list(s.data.transitions)
        .filter((t) => t.usecase === id)
        .map((t) => ({ spec: s, from: t.from, to: t.to })),
    );
  if (rows.length === 0) return null;
  return (
    <ul>
      {rows.map((r, i) => (
        <li key={i}>
          変える状態：<SpecLink to={r.spec.id}>{r.spec.title}</SpecLink>（{r.from || '始まり'} →{' '}
          {r.to || '終わり'}）
        </li>
      ))}
    </ul>
  );
}

const ACCESS = ['作成', '参照', '更新', '削除'];

/** ユースケース × 情報 */
export function UsecaseMatrix() {
  const { of } = useModel();
  const usecases = of('usecases');
  const information = of('information');
  if (usecases.length === 0 || information.length === 0) {
    return <Empty>ユースケースと情報がそろうと、表が出る。</Empty>;
  }
  const cell = (uc: Spec, info: Spec): string => {
    const used = list(uc.data.information).filter((i) => i.ref === info.slug);
    if (used.length === 0) return '';
    const access = new Set(used.flatMap((i) => list(i.access)));
    return ACCESS.filter((a) => access.has(a)).join('・') || '○';
  };
  return (
    <table>
      <thead>
        <tr>
          <th></th>
          {information.map((i) => (
            <th key={i.id}>
              <SpecLink to={i.id}>{i.title}</SpecLink>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {usecases.map((uc) => (
          <tr key={uc.id}>
            <th>
              <SpecLink to={uc.id}>{uc.title}</SpecLink>
            </th>
            {information.map((i) => (
              <td key={i.id}>{cell(uc, i)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 情報モデル：情報どうしの関係と、情報が持つ状態モデル */
export function InformationModel() {
  const { of, name } = useModel();
  const information = of('information');
  if (information.length === 0) return <Empty>情報がまだない。</Empty>;

  const id = idMaker();
  const lines: string[] = [];
  for (const context of new Set(information.map((s) => s.data.context || ''))) {
    const nodes = information
      .filter((s) => (s.data.context || '') === context)
      .map((s) => `${id(s.slug)}[(${label(s.title)})]:::information`);
    if (context) pushGroup(lines, id(`context:${context}`), context, nodes);
    else lines.push(...nodes);
  }
  const drawn = new Set<string>();
  for (const s of information) {
    for (const other of list(s.data.related)) {
      // 両側に書かれていても、線は 1 本
      const key = [s.slug, other].sort().join('|');
      if (drawn.has(key)) continue;
      drawn.add(key);
      lines.push(`${id(s.slug)} --- ${id(other)}`);
    }
    for (const m of list(s.data.states)) {
      lines.push(`${id(`state:${m}`)}(${label(name('states', m))}):::state`);
      lines.push(`${id(s.slug)} -.- ${id(`state:${m}`)}`);
    }
  }
  return <Flowchart direction="LR" lines={lines} />;
}

/** 状態遷移図 */
export function StateDiagram({ data }: { data: Data }) {
  const { name } = useModel();
  const states = list(data.states);
  if (states.length === 0) return <Empty>状態がまだない。</Empty>;

  const id = idMaker();
  const lines = states.map((s) => `${id(s.name)}(${label(s.name)}):::state`);
  const transitions = list(data.transitions);
  if (transitions.some((t) => !t.from)) lines.push('start((" ")):::system');
  if (transitions.some((t) => !t.to)) lines.push('finish(((" "))):::system');
  for (const t of transitions) {
    const by = t.usecase ? name('usecases', t.usecase) : t.trigger;
    lines.push(
      `${t.from ? id(t.from) : 'start'} -->${by ? `|${label(by)}|` : ''} ${t.to ? id(t.to) : 'finish'}`,
    );
  }
  return (
    <>
      <Flowchart direction="LR" lines={lines} />
      <ValueTable values={states} heading="状態" />
    </>
  );
}

/** 状態モデルの一覧 */
export function StateTable() {
  return (
    <ElementTable category="states" columns={{ context: 'コンテキスト', codeName: 'コードでの名前' }} />
  );
}
