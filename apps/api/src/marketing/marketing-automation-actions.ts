import { BadRequestException } from '@nestjs/common';
import {
  evaluateConditions,
  validateConditions,
  validateFacts,
  type Conditions,
  type Facts,
} from './marketing-automation-conditions';

export const actionTypes = [
  'SEND_TEMPLATE',
  'SEND_MESSAGE',
  'WAIT',
  'EVALUATE_CONDITION',
  'BRANCH',
  'GOAL',
  'ADD_TAG',
  'UPDATE_ATTRIBUTE',
  'NOTIFY_OPERATOR',
  'ASSIGN_CONVERSATION',
  'ACTIVATE_AGO_TASK',
  'END',
] as const;

type ActionType = (typeof actionTypes)[number];
export type AutomationAction = {
  type: ActionType;
  targetKey?: string;
  minutes?: number;
  conditions?: Conditions;
  value?: string | boolean;
  next?: number;
  onTrue?: number;
  onFalse?: number;
  goalName?: string;
};

const actionRequirements = {
  SEND_TEMPLATE: ['targetKey'],
  SEND_MESSAGE: ['targetKey'],
  WAIT: ['minutes'],
  EVALUATE_CONDITION: ['conditions'],
  BRANCH: ['conditions', 'onTrue', 'onFalse'],
  GOAL: ['goalName', 'conditions'],
  ADD_TAG: ['targetKey'],
  UPDATE_ATTRIBUTE: ['targetKey', 'value'],
  NOTIFY_OPERATOR: ['targetKey'],
  ASSIGN_CONVERSATION: ['targetKey'],
  ACTIVATE_AGO_TASK: ['targetKey'],
  END: [],
} satisfies Record<ActionType, (keyof AutomationAction)[]>;

export function validateActions(actions: AutomationAction[]) {
  for (const action of actions) {
    const required: readonly string[] = actionRequirements[action.type];
    const parameters = Object.keys(action).filter(
      (key) =>
        key !== 'type' &&
        (key !== 'next' || action.type === 'END' || action.type === 'BRANCH') &&
        action[key as keyof AutomationAction] !== undefined,
    );
    if (
      parameters.length !== required.length ||
      !required.every((key) => parameters.includes(key))
    ) {
      throw new BadRequestException(
        'Los parámetros no corresponden al tipo de acción.',
      );
    }
    if (action.conditions) validateConditions(action.conditions);
    if (action.type === 'GOAL' && !action.goalName?.trim()) {
      throw new BadRequestException('Introduce un nombre para el objetivo.');
    }
    if (action.type === 'UPDATE_ATTRIBUTE') {
      if (
        action.targetKey !== 'customerTier' &&
        action.targetKey !== 'variableFlag'
      ) {
        throw new BadRequestException(
          'El atributo no está autorizado para la simulación.',
        );
      }
      validateFacts({ [action.targetKey]: action.value });
    } else if (
      action.targetKey &&
      !/^synthetic:[a-z][a-z0-9_-]{0,63}$/u.test(action.targetKey)
    ) {
      throw new BadRequestException(
        'Usa una referencia sintética para el destino de la acción.',
      );
    }
  }
  if (!usesConnections(actions)) return;

  const reachable = new Set([1]);
  for (const [index, action] of actions.entries()) {
    const position = index + 1;
    if (!reachable.has(position))
      throw new BadRequestException(
        'Hay pasos sin conexión desde el disparador.',
      );
    const destinations =
      action.type === 'BRANCH'
        ? [action.onTrue!, action.onFalse!]
        : action.type === 'END'
          ? []
          : [action.next ?? (position < actions.length ? position + 1 : 0)];
    for (const destination of destinations) {
      if (destination === 0) continue;
      if (
        !Number.isInteger(destination) ||
        destination <= position ||
        destination > actions.length
      )
        throw new BadRequestException(
          'Conecta cada salida a un paso posterior o a la finalización.',
        );
      reachable.add(destination);
    }
  }
}

function usesConnections(actions: AutomationAction[]) {
  return actions.some(
    (action) => action.type === 'BRANCH' || action.next !== undefined,
  );
}

export function simulateActions(
  actions: AutomationAction[],
  eligible: boolean,
  facts: Facts,
  virtualTime: Date,
  offset = 0,
) {
  const context = { ...facts };
  let time = virtualTime.getTime();
  let waitMinutes: number | null = null;
  let stopped = !eligible ? 'TRIGGER_CONDITIONS_NOT_MET' : null;
  const connected = usesConnections(actions);
  let nextPosition = offset + 1;

  const executeStep = (action: AutomationAction, index: number) => {
    const step = {
      position: index + 1,
      type: action.type,
      simulatedAt: new Date(time).toISOString(),
    };
    if (stopped)
      return { ...step, status: 'SKIPPED' as const, reason: stopped };

    if (action.type === 'SEND_TEMPLATE' || action.type === 'SEND_MESSAGE') {
      const reason =
        context.hasConsent !== true
          ? 'CONSENT_REQUIRED'
          : action.type === 'SEND_MESSAGE' && context.serviceWindowOpen !== true
            ? 'SERVICE_WINDOW_REQUIRED'
            : 'DISPATCH_DISABLED';
      stopped = reason;
      return {
        ...step,
        status: 'BLOCKED' as const,
        reason,
        targetKey: action.targetKey,
      };
    }

    const simulated = { ...step, status: 'SIMULATED' as const };
    switch (action.type) {
      case 'WAIT':
        waitMinutes = action.minutes!;
        time += waitMinutes * 60_000;
        return { ...simulated, resumesAt: new Date(time).toISOString() };
      case 'EVALUATE_CONDITION': {
        const evaluation = evaluateConditions(action.conditions!, context);
        if (!evaluation.passed) stopped = 'ACTION_CONDITIONS_NOT_MET';
        return { ...simulated, evaluation };
      }
      case 'BRANCH': {
        const evaluation = evaluateConditions(action.conditions!, context);
        nextPosition = evaluation.passed ? action.onTrue! : action.onFalse!;
        return { ...simulated, evaluation, destination: nextPosition };
      }
      case 'GOAL': {
        const evaluation = evaluateConditions(action.conditions!, context);
        return {
          ...simulated,
          evaluation,
          goal: { name: action.goalName!, reached: evaluation.passed },
        };
      }
      case 'UPDATE_ATTRIBUTE':
        Object.assign(context, { [action.targetKey!]: action.value });
        return {
          ...simulated,
          targetKey: action.targetKey,
          value: action.value,
        };
      case 'END':
        stopped = 'FLOW_ENDED';
        return simulated;
      default:
        return { ...simulated, targetKey: action.targetKey };
    }
  };

  const actionResults: ReturnType<typeof executeStep>[] = [];
  while (nextPosition > 0 && nextPosition <= actions.length) {
    const index = nextPosition - 1;
    const action = actions[index];
    nextPosition = action.next ?? index + 2;
    actionResults.push(executeStep(action, index));
    if (waitMinutes !== null || (connected && stopped)) break;
  }
  return {
    actionResults,
    context,
    waitMinutes,
    nextOffset: nextPosition === 0 ? actions.length : nextPosition - 1,
    virtualTime: new Date(time).toISOString(),
  };
}
