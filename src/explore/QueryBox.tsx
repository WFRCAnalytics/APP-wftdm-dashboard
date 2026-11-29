// 065-chart-builder: the Query box. A Builder tab (starter queries and a vertical pipeline of steps: table, joins, filter,
// summarize, columns/sort/limit, each with its row count) and a SQL tab (highlighted editor), with one Run and Save footer.
// All scrolling happens inside the box. Contract: specs/065-chart-builder/contracts/builder-ui.md.
import { useRef, useState } from 'react'
import { ArrowUpDown, ChevronRight, Filter, Link2, Play, Plus, Sigma, Sparkles, Table2, X } from 'lucide-react'
import { exact } from '@/charts/lib/format'
import { Segmented } from '@/components/ui/segmented'
import { chartRole, TYPE_LABEL } from '@/charts/builder/columnTypes'
import { Btn, SearchPopover, TablePicker, XSelect, type PopAction, type PopItem } from '@/explore/parts'
import { highlightSql } from '@/explore/sql/highlight'
import { checkName, saveMyTable } from '@/explore/sql/myTables'
import {
  autoKeys, buildSql, emptyModel, isListOp, isPickType, listVal, opLabel, opsFor, parseList, planQuery, suggestJoins, toggleSelect, maxJoins,
  type AggFn, type FilterOp, type JoinSpec, type JoinType, type QueryModel,
} from '@/explore/sql/queryModel'
import type { DataTabModel } from '@/explore/useDataTab'
import { getExploreOptions } from '@/explore/options'
import { cancelRunning } from '@/services/duckdb'
import { resetQuery, setExplore } from '@/state/exploreState'
import { roleOfType } from '@/explore/typeRole'
import { useDistinct } from '@/explore/useDistinct'

const AGGS: AggFn[] = ['sum', 'mean', 'median', 'min', 'max', 'count']
const JOIN_TYPES: { k: JoinType; label: string; tip: string; fill: string }[] = [
  { k: 'inner', label: 'Inner join', tip: 'Inner: only rows that match', fill: 'M12 7.76A6 6 0 0 1 12 16.24A6 6 0 0 1 12 7.76z' },
  { k: 'left', label: 'Left join', tip: 'Left: every left row', fill: 'M3 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0' },
  { k: 'right', label: 'Right join', tip: 'Right: every right row', fill: 'M9 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0' },
  { k: 'full', label: 'Full join', tip: 'Full: every row from both', fill: 'M3 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0M9 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0' },
]
const JOIN_EXPLAIN: Record<JoinType, string> = {
  inner: 'Keeps only the rows that have a match in both tables.',
  left: 'Keeps every row from the left table. Rows with no match get blanks for the new columns.',
  right: 'Keeps every row from the joined table. Rows with no match get blanks for the left columns.',
  full: 'Keeps every row from both tables, matched where possible.',
}
const rows = (n?: number) => (n === undefined ? '' : `${exact(n)} rows`)

export const update = (patch: Partial<QueryModel>) =>
  setExplore((s) => ({ model: { ...s.model, ...patch }, detached: false, sql: '', page: 0 }))

export function QueryBox({ m }: { m: DataTabModel }) {
  const s = m.state
  const [pop, setPop] = useState<{ kind: 'cols' | 'group' | 'val'; rect: DOMRect; i?: number } | null>(null)
  const plan = m.plan
  const { features } = getExploreOptions()
  // with the SQL tab off by the deployer (`features.sql_tab: false`) the box is the builder only, whatever was open before
  const tab = features.sqlTab ? s.queryTab : 'builder'

  return (
    <section className="tile qt">
      <div className="th">
        <div><h2 className="tt">Query</h2><p className="ts">{m.isMine ? 'Preview only. Pick a table to query.' : 'Add steps and the SQL follows.'}</p></div>
        {features.sqlTab && <div className="xseg qtabs"><Segmented label="Query view" value={tab} onChange={(id) => setExplore({ queryTab: id as 'builder' | 'sql' })} options={[{ id: 'builder', label: 'Builder' }, { id: 'sql', label: 'SQL' }]} /></div>}
      </div>
      <div className={`qscroll ${tab === 'sql' ? 'sqlfull' : ''}`}>
        {tab === 'builder' ? <Builder m={m} openPicker={(kind, rect, i) => setPop({ kind, rect, i })} /> : <SqlTab m={m} />}
      </div>
      <Footer m={m} />
      {pop && plan && pop.kind === 'val' && <ValuePicker m={m} i={pop.i ?? 0} rect={pop.rect} onClose={() => setPop(null)} />}
      {pop && plan && pop.kind !== 'val' && (
        <SearchPopover
          anchor={pop.rect}
          title={pop.kind === 'cols' ? 'Choose columns' : 'Group by column'}
          placeholder={pop.kind === 'cols' ? `Search ${plan.cols.length} columns` : 'Search columns'}
          single={pop.kind === 'group'}
          actions={pop.kind === 'cols' ? ([{ label: 'Use all columns', run: () => update({ select: [] }) }] as PopAction[]) : undefined}
          items={(pop.kind === 'cols' ? plan.cols : plan.cols.filter((c) => !plan.group.includes(c.name))).map<PopItem>((c) => ({
            key: c.name, label: c.name, meta: TYPE_LABEL[c.type], on: pop.kind === 'cols' && (s.model.select.length === 0 || s.model.select.includes(c.name)),
            onPick: () => {
              if (pop.kind === 'cols') update({ select: toggleSelect(s.model.select, plan.cols.map((x) => x.name), c.name) })
              else { update({ group: [...s.model.group, c.name] }); setPop(null) }
            },
          }))}
          onClose={() => setPop(null)}
        />
      )}
    </section>
  )
}

// One step of the pipeline. Steps with an `onToggle` are accordion items: collapsed they show a one-line summary and the row count,
// so the whole query takes a few lines; opening one closes the others.
// Pick the value (one for is and is not) or values (several for is any of and is none of) of a filter from the column's own values.
function ValuePicker({ m, i, rect, onClose }: { m: DataTabModel; i: number; rect: DOMRect; onClose(): void }) {
  const model = m.state.model
  const w = model.where[i]
  const bare: QueryModel = { ...model, where: [], group: [], select: [], order: '', limit: '' }
  const rel = m.plan ? buildSql(planQuery(m.plan.input, bare), bare) : ''
  const values = useDistinct(rel, w?.col ?? '')
  if (!w) return null
  const multi = isListOp(w.op)
  const chosen = multi ? parseList(w.val) : w.val ? [w.val] : []
  const setVal = (val: string) => update({ where: model.where.map((x, k) => (k === i ? { ...x, val } : x)) })
  return (
    <SearchPopover
      anchor={rect}
      title={multi ? 'Choose values' : 'Choose a value'}
      placeholder={`Search ${w.col}`}
      single={!multi}
      actions={multi ? ([{ label: 'Clear', run: () => setVal('') }] as PopAction[]) : undefined}
      items={values.map<PopItem>((v) => ({
        key: v, label: v, on: chosen.includes(v),
        onPick: () => {
          if (multi) setVal(listVal(chosen.includes(v) ? chosen.filter((x) => x !== v) : [...chosen, v]))
          else { setVal(v); onClose() }
        },
      }))}
      onClose={onClose}
    />
  )
}

function Step(props: { tone?: string; icon: React.ReactNode; title: string; count?: string; ghost?: boolean; right?: React.ReactNode; summary?: string; open?: boolean; onToggle?(): void; children?: React.ReactNode }) {
  const acc = !!props.onToggle
  const open = !acc || !!props.open
  return (
    <div className={`step ${open ? 'open' : 'shut'}`}>
      <div className={`sico ${props.tone ?? ''}`}>{props.icon}</div>
      <div className={`sbody ${props.ghost ? 'ghost' : ''}`}>
        <div className="shd">
          {acc ? (
            <button type="button" className="sacc" aria-expanded={open} onClick={props.onToggle}>
              <ChevronRight size={13} className="chev" aria-hidden="true" />
              <span className="sn">{props.title}</span>
              {!open && <span className="ssum">{props.summary}</span>}
            </button>
          ) : <span className={`sn ${props.ghost ? 'mute' : ''}`}>{props.title}</span>}
          <span className="cnt">{props.count}</span>{props.right}
        </div>
        {open && props.children}
      </div>
    </div>
  )
}

function Builder({ m, openPicker }: { m: DataTabModel; openPicker(kind: 'cols' | 'group' | 'val', rect: DOMRect, i?: number): void }) {
  const s = m.state
  const model = s.model
  const plan = m.plan
  const openStep = s.openStep
  const setOpenStep = (next: string | ((o: string) => string)) => setExplore((st) => ({ openStep: typeof next === 'function' ? next(st.openStep) : next }))
  const toggle = (id: string) => () => setOpenStep((o) => (o === id ? '' : id))
  const tableOpts = m.tableOptions.filter((t) => t.missingIn.length === 0)
  const candidates: { label: string; table: string; model: Partial<QueryModel> }[] = [
    { label: 'Households with their vehicles', table: 'households', model: { joins: [{ table: 'vehicles', type: 'left', keys: [{ l: 'hh_id', r: 'hh_id' }] }] } },
    { label: 'Persons with their household', table: 'persons', model: { joins: [{ table: 'households', type: 'inner', keys: [{ l: 'hh_id', r: 'hh_id' }] }] } },
  ]
  const firstCategory = plan?.cols.find((c) => c.type === 'category' && c.name !== 'scenario')
  if (firstCategory && !m.isMine) candidates.push({ label: `Row counts by ${firstCategory.name}`, table: plan!.input.table, model: { group: [firstCategory.name], fn: 'count', order: 'n', dir: 'desc' } })
  const starters = candidates.filter((x) => m.tableOptions.some((t) => t.name === x.table && t.missingIn.length === 0))

  if (m.isMine) return <p className="hint" style={{ padding: 18 }}>This is a saved table. Pick a source table in the top bar to build a query.</p>
  if (!plan) return <p className="hint" style={{ padding: 18 }}>{m.ready ? '' : 'Loading the table…'}</p>

  const setJoin = (i: number, patch: Partial<JoinSpec>) => update({ joins: model.joins.map((j, k) => (k === i ? { ...j, ...patch } : j)) })
  const sugs = suggestJoins(plan.input, plan, model)
  const quant = plan.cols.filter((c) => roleOfType(c.type) === 'q' && !plan.group.includes(c.name))
  const okJoins = plan.joins.filter((j) => j.ok)

  return (
    <>
      {s.detached && (
        <div className="paused"><span>The builder is paused because you edited the SQL by hand.</span><button type="button" className="lnk" onClick={() => setExplore({ detached: false, sql: '', queryTab: 'builder' })}>Back to the builder</button></div>
      )}
      {starters.length > 0 && (
        <div className="starters">
          <span className="lab">Try one of these</span>
          <div className="chips">
            {starters.map((x) => (
              <button key={x.label} type="button" className="chipb" onClick={() => setExplore(resetQuery({ table: `t:${x.table}`, model: { ...emptyModel(), ...x.model }, queryTab: 'builder' }))}>
                <Sparkles size={13} aria-hidden="true" />{x.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className={`pipe ${s.detached ? 'dis' : ''}`} style={{ padding: 'calc(var(--spacing) * 3.5) calc(var(--spacing) * 4.5) calc(var(--spacing) * 1)' }}>
        <Step tone="s-src" icon={<Table2 size={16} aria-hidden="true" />} title="Table" count={rows(m.counts.source)} summary={s.table.replace(/^[tm]:/, '')} open={openStep === 'table'} onToggle={toggle('table')}>
          <TablePicker ariaLabel="Source table" label={s.table.startsWith('m:') ? `My table · ${s.mine.find((t) => `m:${t.id}` === s.table)?.name ?? ''}` : s.table.replace(/^t:/, '') || 'Pick a table'}
            items={[
              ...tableOpts.map((t) => ({ key: `t:${t.name}`, label: t.name, on: s.table === `t:${t.name}`, onPick: () => setExplore(resetQuery({ table: `t:${t.name}` })) })),
              ...s.mine.map((t) => ({ key: `m:${t.id}`, label: `My table · ${t.name}`, on: s.table === `m:${t.id}`, onPick: () => setExplore(resetQuery({ table: `m:${t.id}` })) })),
            ]} />
        </Step>

        {model.joins.map((j, i) => {
          const pj = plan.joins[i]
          const lNames = pj?.leftNames ?? plan.names
          const rNames = pj?.rightNames ?? []
          return (
            <Step key={i} tone="s-join" icon={<Link2 size={16} aria-hidden="true" />} title="Join" count={pj?.ok ? rows(m.counts.joins[i]) : ''} summary={`${j.type} join ${j.table}${j.keys.length ? ` on ${j.keys.map((k) => k.l).join(', ')}` : ''}`} open={openStep === `join${i}`} onToggle={toggle(`join${i}`)}
              right={<button type="button" className="x2" aria-label="Remove this join" onClick={() => update({ joins: model.joins.filter((_, k) => k !== i) })}><X size={12} /></button>}>
              <div className="jrow">
                <span className="tch">{i === 0 ? plan.input.table : 'Result so far'}</span>
                <div className="jt" role="group" aria-label="Join type">
                  {JOIN_TYPES.map((t) => (
                    <button key={t.k} type="button" className={`jb tp ${j.type === t.k ? 'on' : ''}`} data-tip={t.tip} aria-pressed={j.type === t.k} aria-label={t.label} onClick={() => setJoin(i, { type: t.k })}>
                      <svg width="30" height="20" viewBox="2 4 20 16" aria-hidden="true"><path d={t.fill} fill="currentColor" fillOpacity=".45" stroke="none" /><path d="M3 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0M9 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
                    </button>
                  ))}
                </div>
                <XSelect className="mini sel2" aria-label="Table to join" value={j.table} onChange={(e) => setJoin(i, { table: e.target.value, keys: autoKeys(plan.input, e.target.value, lNames) })}>
                  {Object.keys(plan.input.tables).filter((t) => t !== plan.input.table).map((t) => <option key={t} value={t}>{t}</option>)}
                </XSelect>
              </div>
              <p className="jx">{JOIN_EXPLAIN[j.type]}</p>
              <div className="jk">
                {j.keys.map((k, ki) => (
                  <div className="kr" key={ki}>
                    <XSelect className="mini sel2" aria-label="Column from the left table" value={k.l} onChange={(e) => setJoin(i, { keys: j.keys.map((q, z) => (z === ki ? { ...q, l: e.target.value } : q)) })}>{lNames.map((n) => <option key={n} value={n}>{n}</option>)}</XSelect>
                    <span className="eq">=</span>
                    <XSelect className="mini sel2" aria-label="Column from the joined table" value={k.r} onChange={(e) => setJoin(i, { keys: j.keys.map((q, z) => (z === ki ? { ...q, r: e.target.value } : q)) })}>{rNames.map((n) => <option key={n} value={n}>{n}</option>)}</XSelect>
                    <button type="button" className="x2" aria-label="Remove this key pair" onClick={() => setJoin(i, { keys: j.keys.filter((_, z) => z !== ki) })}><X size={12} /></button>
                  </div>
                ))}
                <div className="rrow">
                  <button type="button" className="lnk" onClick={() => setJoin(i, { keys: [...j.keys, { l: lNames[0] ?? '', r: rNames[0] ?? '' }] })}>Add a key pair</button>
                  {pj && !pj.ok && <span className="warnt">Pick the columns that match in both tables.</span>}
                </div>
              </div>
            </Step>
          )
        })}

        {model.joins.length < maxJoins() && (
          <Step tone="s-add" icon={<Plus size={14} aria-hidden="true" />} title="Join another table" summary={sugs.length ? `${sugs.length} suggested` : "pick a table"} open={openStep === "addjoin"} onToggle={toggle("addjoin")}>
            <div className="chips">
              {sugs.map((x) => (
                <button key={x.table} type="button" className="chipb" onClick={() => { update({ joins: [...model.joins, { table: x.table, type: 'left', keys: x.keys }] }); setOpenStep(`join${model.joins.length}`) }}>
                  {x.table}<span className="sub">on {x.keys.map((k) => k.l).join(', ')}</span>
                </button>
              ))}
              <XSelect className="mini sel2" aria-label="Join any other table" value="" onChange={(e) => { if (!e.target.value) return; update({ joins: [...model.joins, { table: e.target.value, type: 'left', keys: autoKeys(plan.input, e.target.value, plan.names) }] }); setOpenStep(`join${model.joins.length}`) }}>
                <option value="">Another table…</option>
                {Object.keys(plan.input.tables).filter((t) => t !== plan.input.table && !model.joins.some((j) => j.table === t)).map((t) => <option key={t} value={t}>{t}</option>)}
              </XSelect>
            </div>
            {sugs.length === 0 && <p className="hint">No other table shares a column name with this one, but you can still pick one and choose the matching columns.</p>}
          </Step>
        )}

        <Step tone="s-flt" icon={<Filter size={16} aria-hidden="true" />} title="Filter" count={model.where.length ? rows(m.counts.filter) : ''} summary={model.where.length ? model.where.map((w) => `${w.col} ${w.op} ${w.val || '…'}`).join(', ') : 'none'} open={openStep === 'filter'} onToggle={toggle('filter')}>
          {model.where.map((w, i) => {
            const ct = plan.cols.find((c) => c.name === w.col)?.type ?? 'text'
            const ops = opsFor(ct)
            const pick = isPickType(ct)
            const list = isListOp(w.op) ? parseList(w.val) : []
            const setW = (patch: Partial<typeof w>) => update({ where: model.where.map((x, k) => (k === i ? { ...x, ...patch } : x)) })
            return (
              <div className="frow fl" key={i}>
                <XSelect className="mini sel2" aria-label="Filter column" value={w.col} onChange={(e) => {
                  const nt = plan.cols.find((c) => c.name === e.target.value)?.type ?? 'text'
                  const nops = opsFor(nt)
                  setW({ col: e.target.value, op: nops.includes(w.op) ? w.op : nops[0], val: '' })
                }}>{plan.names.map((n) => <option key={n} value={n}>{n}</option>)}</XSelect>
                <XSelect className="mini sel2" aria-label="Filter operator" value={w.op} onChange={(e) => {
                  const op = e.target.value as FilterOp
                  const val = isListOp(op) === isListOp(w.op) ? w.val : isListOp(op) ? listVal(w.val ? [w.val] : []) : (parseList(w.val)[0] ?? '')
                  setW({ op, val })
                }}>{ops.map((o) => <option key={o} value={o}>{opLabel(o, ct)}</option>)}</XSelect>
                {pick ? (
                  <button type="button" className="mini w vpick" aria-label="Filter value" aria-haspopup="dialog" onClick={(e) => openPicker('val', e.currentTarget.getBoundingClientRect(), i)}>
                    {isListOp(w.op) ? (list.length ? list.join(', ') : 'pick values') : (w.val || 'pick a value')}
                  </button>
                ) : (
                  <input className="mini w" aria-label="Filter value" value={w.val} placeholder={chartRole(ct) === 't' ? 'YYYY-MM-DD' : 'value'} onChange={(e) => setW({ val: e.target.value })} />
                )}
                <button type="button" className="x2" aria-label="Remove filter" onClick={() => update({ where: model.where.filter((_, k) => k !== i) })}><X size={12} /></button>
              </div>
            )
          })}
          <div className="rrow">
            <button type="button" className="lnk" onClick={() => { if (plan.names.length) update({ where: [...model.where, { col: plan.names[Math.min(plan.names.length - 1, 2)], op: '=', val: '' }] }) }}>Add a filter</button>
            {model.where.length === 0 && <span className="hint">Keep only the rows you care about.</span>}
          </div>
        </Step>

        <Step tone="s-sum" icon={<Sigma size={16} aria-hidden="true" />} title="Summarize" count={plan.group.length ? rows(m.counts.summary) : ''} summary={plan.group.length ? `${plan.fn}${plan.fn === 'count' ? '' : ` of ${plan.aggCol}`} by ${plan.group.join(', ')}` : 'none'} open={openStep === 'summary'} onToggle={toggle('summary')}>
          <div className="chips">
            {plan.group.map((g) => <button key={g} type="button" className="cc" aria-label={`Remove ${g} from group by`} onClick={() => update({ group: model.group.filter((x) => x !== g) })}>{g}<X size={10} strokeWidth={2.6} aria-hidden="true" /></button>)}
            <button type="button" className="lnk" aria-haspopup="dialog" onClick={(e) => openPicker('group', e.currentTarget.getBoundingClientRect())}>Group by…</button>
          </div>
          {plan.group.length > 0 ? (
            <div className="frow">
              <XSelect className="mini sel2" aria-label="Aggregate" value={plan.fn} onChange={(e) => update({ fn: e.target.value as AggFn })}>{AGGS.map((a) => <option key={a} value={a}>{a}</option>)}</XSelect>
              <span className="lab">of</span>
              <XSelect className="mini sel2" aria-label="Aggregated column" value={plan.aggCol} onChange={(e) => update({ aggCol: e.target.value })}>{quant.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}</XSelect>
            </div>
          ) : <p className="hint">Group rows to count or total them, for example trips by mode.</p>}
        </Step>

        <Step icon={<ArrowUpDown size={16} aria-hidden="true" />} title="Columns, sort and limit" summary={[plan.selCols.length ? `${plan.selCols.length} of ${plan.cols.length} columns` : 'all columns', model.order ? `sorted by ${model.order}` : '', model.limit ? `limit ${model.limit}` : ''].filter(Boolean).join(', ')} open={openStep === 'cols'} onToggle={toggle('cols')}>
          <div className="frow"><Btn small aria-haspopup="dialog" onClick={(e) => openPicker('cols', e.currentTarget.getBoundingClientRect())}>{plan.selCols.length ? `${plan.selCols.length} of ${plan.cols.length} columns` : `All ${plan.cols.length} columns`}</Btn></div>
          <div className="frow nw">
            <span className="lab">Sort by</span>
            <XSelect className="mini sel2" aria-label="Sort column" value={plan.outCols.some((c) => c.name === model.order) ? model.order : ''} onChange={(e) => update({ order: e.target.value })}>
              <option value="">none</option>{plan.outCols.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
            </XSelect>
            <XSelect className="mini sel2" aria-label="Sort direction" value={model.dir} onChange={(e) => update({ dir: e.target.value as 'asc' | 'desc' })}><option value="desc">descending</option><option value="asc">ascending</option></XSelect>
          </div>
          <div className="frow nw">
            <span className="lab">Limit</span>
            <input className="mini w" aria-label="Row limit" value={model.limit} placeholder="none" onChange={(e) => update({ limit: e.target.value.replace(/[^0-9]/g, '') })} />
          </div>
        </Step>
      </div>
      {okJoins.length === 0 && null}
    </>
  )
}

function SqlTab({ m }: { m: DataTabModel }) {
  const s = m.state
  const ta = useRef<HTMLTextAreaElement>(null)
  const text = m.sql
  const tokens = highlightSql(text)
  const lines = text.split('\n').map((_, i) => i + 1)

  const onChange = (value: string) => {
    const plan = m.plan
    if (plan && !s.detached) {
      const lim = /\blimit\s+(\d+)\s*;?\s*$/i.exec(value)
      const cand: QueryModel = { ...s.model, limit: lim ? lim[1] : '' }
      const norm = (x: string) => x.replace(/\s+/g, ' ').replace(/;\s*$/, '').trim().toLowerCase()
      if (norm(buildSql(planQuery(plan.input, cand), cand)) === norm(value)) { setExplore({ model: cand, detached: false, sql: '' }); return }
    }
    setExplore({ detached: true, sql: value })
  }
  const copy = () => { ta.current?.select(); try { document.execCommand('copy') } catch { /* the text stays selected */ } }
  return (
    <div className="sqlpane">
      <div className="th">
        <div><p className="ts" style={{ margin: 0 }}>{s.detached ? 'You edited the SQL by hand, so the builder is paused. It runs as written.' : 'Read-only SQL. Edit it directly and it takes over from the builder.'}</p></div>
        <div className="rrow">
          {s.detached && <><span className="badge warnb">edited by hand</span><button type="button" className="lnk" onClick={() => setExplore({ detached: false, sql: '', queryTab: 'builder' })}>Back to the builder</button></>}
          <Btn small onClick={copy}>Copy</Btn>
        </div>
      </div>
      <div className="ed">
        <div className="edscroll">
          <div className="gut" aria-hidden="true">{lines.map((n) => <div key={n}>{n}</div>)}</div>
          <div className="edc">
            <pre aria-hidden="true">{tokens.map((t, i) => <span key={i} className={t.c}>{t.t}</span>)}</pre>
            <textarea ref={ta} className="edta" spellCheck={false} wrap="off" aria-label="SQL query" value={text} onChange={(e) => onChange(e.target.value)} />
          </div>
        </div>
      </div>
    </div>
  )
}

function Footer({ m }: { m: DataTabModel }) {
  const s = m.state
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const running = m.status === 'running'
  const save = async () => {
    const ok = checkName(name, s.mine.map((t) => t.name))
    if (!ok.ok) { setNote(ok.reason); return }
    try {
      const info = await saveMyTable(ok.name, m.sql)
      setExplore((st) => ({ mine: [...st.mine, { id: `m${st.nextId}`, name: ok.name, sql: m.sql, columns: info.columns, rowCount: info.rowCount }], nextId: st.nextId + 1 }))
      setName('')
      setNote(`Saved as ${ok.name}. Charts can use it now.`)
    } catch (e) { setNote((e as Error).message) }
  }
  const status =
    m.status === 'ok' ? `${exact(m.rows.length)} rows on this page, ${m.columns.length} columns${m.ms !== null ? ` in ${m.ms} ms` : ''}`
      : running ? 'Running…' : m.status === 'idle' ? '' : m.message || 'Cancelled.'
  return (
    <div className="qfoot">
      <div className="actions">
        {running
          ? <Btn className="px-4" onClick={() => void cancelRunning()}>Cancel</Btn>
          : <Btn variant="primary" className="px-4" onClick={() => setExplore({ runNonce: s.runNonce + 1 })}><Play size={14} fill="currentColor" aria-hidden="true" />Run query</Btn>}
        <span className={`runmsg ${m.status === 'ok' ? 'ok' : ''}`} role="status">{note || status}</span>
      </div>
      {getExploreOptions().features.myTables && (
        <div className="save">
          <input className="inp" aria-label="Name for the saved table" value={name} placeholder="Name this result to reuse it in charts" onChange={(e) => { setName(e.target.value); setNote('') }} />
          <Btn disabled={m.status !== 'ok'} onClick={() => void save()}>Save as table</Btn>
        </div>
      )}
    </div>
  )
}
