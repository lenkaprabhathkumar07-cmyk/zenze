import type { Mystery3DSceneConfig } from './types';

export interface MissionStepDef {
  id: string;
  stepNumber: number;
  title: string;
  detail: string;
  done: boolean;
}

export interface MissionProgressInput {
  openedContainerIds?: string[];
  collectedItemIds?: string[];
  heldItemIds?: string[];
  unlockedDoorIds?: string[];
  openedDoorIds?: string[];
  inspectedDocIds?: string[];
  revealedSecretIds?: string[];
  toggledSwitchIds?: string[];
  mechanismSolved?: boolean;
  completedMissionStepIds?: string[];
}

/**
 * Single source of truth for deriving verified step-by-step mission objectives
 * across all 50 ZENZE 3D Mystery Adventure locations. Used by both server
 * persistence and client HUD so ticks never fire before real verification.
 */
export function computeMissionSteps(
  sceneCfg: Mystery3DSceneConfig | undefined,
  state: MissionProgressInput,
  completed: boolean
): MissionStepDef[] {
  if (!sceneCfg) return [];

  const openedCont = new Set(state.openedContainerIds || []);
  const collected = new Set(state.collectedItemIds || []);
  const held = new Set(state.heldItemIds || state.collectedItemIds || []);
  const unlockedDoors = new Set([
    ...(state.unlockedDoorIds || []),
    ...(state.openedDoorIds || []),
  ]);
  const openedDoors = new Set(state.openedDoorIds || []);
  const inspectedDocs = new Set(state.inspectedDocIds || []);
  const revealedSecrets = new Set(state.revealedSecretIds || []);
  const toggledSwitches = new Set(state.toggledSwitchIds || []);
  const savedDone = new Set(state.completedMissionStepIds || []);
  const mechSolved = Boolean(state.mechanismSolved || completed);

  const rawSteps: Array<Omit<MissionStepDef, 'stepNumber'>> = [];

  const desk = sceneCfg.containers.find((c) => c.id === 'cont_desk');
  if (desk) {
    rawSteps.push({
      id: 'open_desk',
      title: 'Search the Entry Desk',
      detail: 'Walk to the entry desk and press E to slide open the drawer.',
      done: savedDone.has('open_desk') || openedCont.has(desk.id) || mechSolved,
    });
  }

  const deskKey = sceneCfg.items.find((it) => it.id === 'key_brass');
  if (deskKey) {
    rawSteps.push({
      id: 'pickup_desk_key',
      title: `Collect the ${deskKey.label}`,
      detail: 'Pick up the key from the open desk drawer using the pickup card or E.',
      done:
        savedDone.has('pickup_desk_key') ||
        collected.has(deskKey.id) ||
        held.has(deskKey.id) ||
        mechSolved,
    });
  }

  const cupboard = sceneCfg.containers.find((c) => c.id === 'cont_cupboard');
  if (cupboard) {
    rawSteps.push({
      id: 'open_cupboard',
      title: 'Search the Cupboard',
      detail: cupboard.lockedByItemId
        ? `Unlock the cupboard with ${deskKey?.label || 'the Brass Key'} and inspect inside.`
        : 'Approach the oak supply cupboard and press E to open its doors.',
      done: savedDone.has('open_cupboard') || openedCont.has(cupboard.id) || mechSolved,
    });
  }

  const vaultKey = sceneCfg.items.find((it) => it.id === 'key_vault_silver');
  if (vaultKey) {
    rawSteps.push({
      id: 'pickup_vault_key',
      title: `Collect ${vaultKey.label}`,
      detail: 'Take the gleaming passkey from inside the open cupboard shelf.',
      done:
        savedDone.has('pickup_vault_key') ||
        collected.has(vaultKey.id) ||
        held.has(vaultKey.id) ||
        mechSolved,
    });
  }

  const mainDocs = sceneCfg.documents.filter(
    (d) => !d.parentContainerId || openedCont.has(d.parentContainerId)
  );
  const totalDocs = sceneCfg.documents.length;
  if (totalDocs > 0) {
    const readCount = sceneCfg.documents.filter((d) => inspectedDocs.has(d.id)).length;
    const needed = Math.min(totalDocs, 2);
    const nextUnread = mainDocs.find((d) => !inspectedDocs.has(d.id));
    rawSteps.push({
      id: 'inspect_clues',
      title: `Inspect Clues (${Math.min(readCount, needed)}/${needed})`,
      detail:
        nextUnread && readCount < needed
          ? `Read "${nextUnread.title}" to uncover the lock clue.`
          : 'Review discovered notes and photos to reveal the lock solution.',
      done: savedDone.has('inspect_clues') || readCount >= needed || mechSolved,
    });
  }

  const vaultDoor = sceneCfg.doors.find(
    (d) => Boolean(d.lockedByItemId) || d.id === 'door_vault'
  );
  if (vaultDoor) {
    rawSteps.push({
      id: 'unlock_vault_door',
      title: `Unlock ${vaultDoor.label}`,
      detail: vaultDoor.lockedByItemLabel
        ? `Approach the door, press E, and use ${vaultDoor.lockedByItemLabel}.`
        : 'Approach the main door and press E to unlock it.',
      done:
        savedDone.has('unlock_vault_door') ||
        unlockedDoors.has(vaultDoor.id) ||
        openedDoors.has(vaultDoor.id) ||
        mechSolved,
    });
  }

  if (sceneCfg.secretPassages.length > 0) {
    const sec = sceneCfg.secretPassages[0];
    const doneCount = sceneCfg.secretPassages.filter((sp) => revealedSecrets.has(sp.id)).length;
    rawSteps.push({
      id: 'reveal_secret',
      title: 'Discover the Secret Alcove',
      detail: sec.clueText || 'Inspect suspicious walls or panels for a hidden passage.',
      done: savedDone.has('reveal_secret') || doneCount > 0 || mechSolved,
    });
  }

  if (sceneCfg.mechanism.inputMode === 'switch_pattern' && sceneCfg.switches.length > 0) {
    const nodeSwitches = sceneCfg.switches.filter((sw) =>
      sw.id.toUpperCase().startsWith('SW_NODE_')
    );
    const req =
      nodeSwitches.length > 0
        ? nodeSwitches
        : sceneCfg.switches.filter((sw) => !sw.disarmsTrapId && !sw.revealsSecretId);
    const activeCount = req.filter((sw) => toggledSwitches.has(sw.id)).length;
    const totalReq = nodeSwitches.length >= 2 ? nodeSwitches.length - 1 : req.length || sceneCfg.switches.length;
    const hasExtra = nodeSwitches.length >= 2 && activeCount > totalReq;
    rawSteps.push({
      id: 'toggle_switches',
      title: `Set Conduit Switches (${hasExtra ? activeCount : Math.min(activeCount, totalReq)}/${totalReq})`,
      detail: hasExtra
        ? 'Too many levers are engaged — turn OFF the shorted bypass switch shown in the inspection sheet.'
        : 'Flip only the active conduit switches matching the wiring schematic.',
      done: savedDone.has('toggle_switches') || mechSolved,
    });
  }

  rawSteps.push({
    id: 'solve_mechanism',
    title: `Unlock the ${sceneCfg.mechanism.label}`,
    detail: 'Use your clues (or Hints) and press E on the vault lock mechanism.',
    done: savedDone.has('solve_mechanism') || mechSolved,
  });

  rawSteps.push({
    id: 'exit_portal',
    title: 'Escape Through the Exit Portal',
    detail: 'Step into the glowing green Exit Portal to complete this location.',
    done: savedDone.has('exit_portal') || completed,
  });

  return rawSteps.map((step, index) => ({
    ...step,
    stepNumber: index + 1,
  }));
}

export function getVerifiedCompletedMissionStepIds(
  sceneCfg: Mystery3DSceneConfig | undefined,
  state: MissionProgressInput,
  completed: boolean
): string[] {
  const existing = new Set(state.completedMissionStepIds || []);
  const steps = computeMissionSteps(sceneCfg, state, completed);
  for (const s of steps) {
    if (s.done) existing.add(s.id);
  }
  return Array.from(existing);
}
