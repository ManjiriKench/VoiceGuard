import type {
  AudioQuality,
  ContextSensitivity,
  RecommendedAction,
  RiskLevel,
  RiskThresholds,
  TransactionContext,
} from '@/types/voiceguard';

export interface RiskEvaluationInput {
  syntheticScore: number | null;
  speakerSimilarity: number | null;
  audioQuality: AudioQuality;
  context: TransactionContext | null;
  thresholds: RiskThresholds;
}

export interface RiskEvaluationOutput {
  riskIndex: number | null;
  riskLevel: RiskLevel;
  recommendedAction: RecommendedAction;
  contextSensitivity: ContextSensitivity;
  evidence: string[];
}

export function getContextSensitivity(context: TransactionContext | null): ContextSensitivity {
  if (!context) return 'LOW';
  if (context.transaction_amount >= 500000 || (context.urgency_claimed && context.confidentiality_requested)) {
    return 'CRITICAL';
  }
  if (context.transaction_amount >= 100000 || context.urgency_claimed || !context.caller_known) {
    return 'ELEVATED';
  }
  return 'LOW';
}

/**
 * Frontend mirror of the VoiceGuard operational risk policy (Section 6).
 * Important: Produces an operational risk index (0–100), NOT statistical fraud probability.
 * Authoritative enforcement must always execute on the backend when connected.
 */
export function evaluateRisk(input: RiskEvaluationInput): RiskEvaluationOutput {
  const { syntheticScore, speakerSimilarity, audioQuality, context, thresholds } = input;
  const contextSensitivity = getContextSensitivity(context);
  const evidence: string[] = [];

  if (audioQuality === 'silent' || audioQuality === 'insufficient_evidence' || syntheticScore === null) {
    evidence.push('Insufficient usable speech evidence for reliable synthetic-speech scoring');
    if (contextSensitivity !== 'LOW') {
      evidence.push(`Sensitive workflow context (${contextSensitivity}) — do not bypass verification`);
    }
    return {
      riskIndex: null,
      riskLevel: 'INSUFFICIENT_EVIDENCE',
      recommendedAction: 'RECHECK_AUDIO_OR_VERIFY',
      contextSensitivity,
      evidence,
    };
  }

  let score = syntheticScore * 72;

  if (syntheticScore >= 0.72) {
    evidence.push(`High synthetic speech score (${syntheticScore.toFixed(2)}) observed`);
  } else if (syntheticScore >= 0.45) {
    evidence.push(`Moderate synthetic speech indicators (${syntheticScore.toFixed(2)}) observed`);
  } else {
    evidence.push(`Low synthetic speech indicators (${syntheticScore.toFixed(2)}) — not proof of identity`);
  }

  if (audioQuality === 'noisy') {
    score += 6;
    evidence.push('Background noise detected — assessment reliability reduced');
  } else if (audioQuality === 'low_speech') {
    score += 4;
    evidence.push('Limited speech activity in window');
  }

  if (speakerSimilarity !== null) {
    if (speakerSimilarity < 0.45) {
      score += 18;
      evidence.push(`Weak speaker similarity (${speakerSimilarity.toFixed(2)}) against enrolled reference`);
    } else if (speakerSimilarity < 0.68) {
      score += 8;
      evidence.push(`Borderline speaker similarity (${speakerSimilarity.toFixed(2)}) — verify caller`);
    } else {
      if (syntheticScore >= 0.65) {
        evidence.push('Voice resembles the enrolled speaker but sounds synthetic — possible voice clone');
      } else {
        evidence.push(`No large difference from the enrolled voice (${speakerSimilarity.toFixed(2)}): a weak check, not proof of identity`);
      }
    }
  } else {
    evidence.push('Speaker identity verification unavailable — missing evidence not treated as match');
  }

  if (context) {
    if (context.transaction_amount >= 1000000) {
      score += 16;
      evidence.push(`High-value transaction requested (₹${context.transaction_amount.toLocaleString('en-IN')})`);
    } else if (context.transaction_amount >= 250000) {
      score += 10;
      evidence.push(`Elevated transaction amount (₹${context.transaction_amount.toLocaleString('en-IN')})`);
    }

    if (context.urgency_claimed) {
      score += 7;
      evidence.push('Urgency pressure reported in request context');
    }

    if (context.confidentiality_requested) {
      score += 6;
      evidence.push('Confidentiality / bypass-channel request flagged');
    }

    if (!context.caller_known) {
      score += 5;
      evidence.push('Caller is not marked as a previously known contact');
    }

    if (context.independent_verification_completed) {
      score -= 12;
      evidence.push('Independent verification recorded in workflow context');
    }
  }

  const riskIndex = Math.max(0, Math.min(100, Math.round(score)));

  let riskLevel: RiskLevel;
  let recommendedAction: RecommendedAction;

  if (riskIndex >= thresholds.high_min) {
    riskLevel = 'HIGH';
    recommendedAction = 'PAUSE_AND_ESCALATE';
  } else if (riskIndex > thresholds.low_max) {
    riskLevel = 'VERIFY';
    recommendedAction = 'INDEPENDENT_VERIFICATION';
  } else {
    riskLevel = 'LOW';
    recommendedAction = 'NORMAL_APPROVAL_POLICY';
  }

  // same rule the server enforces: large payments always need verification
  if (
    riskLevel === 'LOW' &&
    context &&
    context.transaction_amount >= 500000 &&
    !context.independent_verification_completed
  ) {
    riskLevel = 'VERIFY';
    recommendedAction = 'INDEPENDENT_VERIFICATION';
    evidence.push('Amount above the policy limit — verification required whatever the voice score');
  }

  return {
    riskIndex,
    riskLevel,
    recommendedAction,
    contextSensitivity,
    evidence,
  };
}
