// =============================================================
// SkillTreePanel.ts  【View パネル：スキルツリー】
// -------------------------------------------------------------
// 4つの枝が上から下へ伸びる。覚えたスキルは光り、前提を満たしたスキルは押せる。
// ポイント（魂のかけら）と覚えたスキルは Storage のメタ記録に保存される（死んでも残る）。
// =============================================================
import { Audio } from '@/core/AudioManager';
import { Storage } from '@/core/Storage';
import { SKILLS, SKILL_BRANCHES, canLearn, getSkill, type SkillDef } from '@/data/skillTree';
import { t } from '@/i18n';
import { clear, h } from '../dom';
import { openModal } from '../components/Modal';
import { attachTooltip } from '../components/Tooltip';

export function openSkillTree(): void {
  const body = h('div.skill-root');
  const m = openModal(t('title.skills'), body, { cls: 'modal-skills' });
  void m;

  const render = () => {
    clear(body);
    const meta = Storage.loadMeta();
    const learned = meta.skills ?? [];
    const points = meta.skillPoints ?? 0;
    body.append(h('div.skill-points', {}, t('skill.points', { n: points })));
    const cols = h('div.skill-cols');
    for (const br of SKILL_BRANCHES) {
      const col = h('div.skill-col', {}, [h('div.skill-branch', {}, `${br.icon} ${br.name}`)]);
      for (const s of SKILLS.filter((x) => x.branch === br.id).sort((a, b) => a.tier - b.tier)) {
        col.append(node(s, learned, points));
      }
      cols.append(col);
    }
    body.append(cols);
  };

  const node = (s: SkillDef, learned: string[], points: number): HTMLElement => {
    const has = learned.includes(s.id);
    const prereq = s.requires.every((r) => learned.includes(r));
    const ok = canLearn(s.id, learned, points);
    const el = h(`div.skill-node${has ? '.learned' : ok ? '.available' : ''}`, {
      onclick: () => {
        if (!ok) { Audio.play('se_error'); return; }
        const meta = Storage.loadMeta();
        meta.skillPoints = (meta.skillPoints ?? 0) - s.cost;
        meta.skills = [...(meta.skills ?? []), s.id];
        Storage.saveMeta(meta);
        Audio.play('se_talent');
        render();
      },
    }, [
      h('div.skill-name', {}, s.name),
      h('div.skill-desc', {}, s.description),
      h('div.skill-cost', {}, has ? t('skill.learned') : `${s.cost}`),
    ]);
    attachTooltip(el, () => has ? t('skill.learned') : !prereq ? `${t('skill.needPrev')}：${s.requires.map((r) => getSkill(r)?.name).join(' / ')}` : points < s.cost ? t('skill.needPoints') : t('skill.learn'));
    return el;
  };

  render();
}
