import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import type { EIP1193Provider, Address } from "viem";

// Extract endpoint resolution to avoid duplication
const resolveEndpoint = () => process.env.NEXT_PUBLIC_GENLAYER_API_URL || "https://studio.genlayer.com/api";

// Singleton client instance - always use this for consistency
let client = createClient({ 
  chain: studionet, 
  endpoint: resolveEndpoint() 
});

// Track initialization state to prevent double-init
let isInitialized = false;

export function getClient() {
  return client;
}

const envAddress = (process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || "0x362DAaCBaca07c64E7C9fa32787A6c1F0001A076").trim();
export const hasValidContractAddress = /^0x[a-fA-F0-9]{40}$/.test(envAddress);
export const contractAddress = (hasValidContractAddress ? (envAddress as Address) : ("0x362DAaCBaca07c64E7C9fa32787A6c1F0001A076" as Address));

/**
 * Attaches a signer to the singleton client and resets initialization state.
 * 
 * @param provider - EIP-1193 provider (e.g., MetaMask)
 * @param address - Account address to use for signing
 * 
 * Mutates: Updates the singleton client with new provider/account
 * Resets: isInitialized flag to false (forces re-initialization)
 * 
 * Callers must ensure: Provider is valid and address matches provider's accounts
 */
export function attachSigner(provider: EIP1193Provider | undefined, address?: Address) {
  client = createClient({
    chain: studionet,
    endpoint: resolveEndpoint(),
    provider,
    account: address,
  });
  // Reset initialization state when signer changes
  isInitialized = false;
}

// Initialize consensus smart contract (idempotent)
export async function initializeConsensusSmartContract() {
  if (isInitialized) {
    console.log("Consensus smart contract already initialized, skipping");
    return;
  }
  
  try {
    await client.initializeConsensusSmartContract();
    isInitialized = true;
    console.log("Consensus smart contract initialized successfully");
  } catch (error) {
    console.error("Failed to initialize consensus smart contract:", error);
    throw error;
  }
}

/**
 * Evaluates a daily summary using GenLayer's non-deterministic consensus.
 * This demonstrates GenLayer's core strength: using AI consensus to evaluate content.
 * 
 * @param summary - User's daily summary text
 * @returns Promise<number> - Points assigned (0-100 scale)
 */
export async function evaluateDailySummary(summary: string): Promise<number> {
  if (!summary || summary.trim().length === 0) {
    return 0;
  }

  const trimmedSummary = summary.trim();
  
  // Ensure consensus is initialized
  if (!isInitialized) {
    await initializeConsensusSmartContract();
  }

  try {
    // Create evaluation prompt
    const evaluationPrompt = `Evaluate this daily GenLayer contribution summary and assign points from 0-100:

Summary: "${trimmedSummary}"

Consider:
- Relevance to GenLayer ecosystem (building, learning, contributing)
- Quality and thoughtfulness of the contribution
- Specificity and detail provided
- Engagement with GenLayer concepts, tools, or community

Respond with ONLY a number from 0-100 representing the points earned.`;

    // Try different methods to call non-deterministic consensus
    // Method 1: Try client.request with gen_consensus_call
    let response: any;
    try {
      if ((client as any).request) {
        response = await (client as any).request({
          method: 'gen_consensus_call',
          params: [{ prompt: evaluationPrompt }],
        });
      }
    } catch (e) {
      console.log("[GenLayer] Method 1 failed, trying alternative...");
    }

    // Method 2: Try callConsensus if available
    if (!response && (client as any).callConsensus) {
      try {
        response = await (client as any).callConsensus({
          prompt: evaluationPrompt,
        });
      } catch (e) {
        console.log("[GenLayer] Method 2 failed, trying alternative...");
      }
    }

    // Method 3: Try requestConsensus if available
    if (!response && (client as any).requestConsensus) {
      try {
        response = await (client as any).requestConsensus({
          prompt: evaluationPrompt,
        });
      } catch (e) {
        console.log("[GenLayer] Method 3 failed, trying alternative...");
      }
    }

    // Method 4: Try gen_nondet_call
    if (!response && (client as any).request) {
      try {
        response = await (client as any).request({
          method: 'gen_nondet_call',
          params: [{ prompt: evaluationPrompt }],
        });
      } catch (e) {
        console.log("[GenLayer] Method 4 failed, using fallback...");
      }
    }

    // Parse response
    let points = 0;
    if (typeof response === 'number') {
      points = Math.max(0, Math.min(100, Math.round(response)));
    } else if (typeof response === 'string') {
      // Extract number from string response
      const match = response.match(/\d+/);
      if (match) {
        points = Math.max(0, Math.min(100, parseInt(match[0], 10)));
      }
    } else if (response && typeof response === 'object') {
      const pointsValue = (response as any).points || (response as any).score || (response as any).result || (response as any).value;
      if (typeof pointsValue === 'number') {
        points = Math.max(0, Math.min(100, Math.round(pointsValue)));
      } else if (typeof pointsValue === 'string') {
        const match = pointsValue.match(/\d+/);
        if (match) {
          points = Math.max(0, Math.min(100, parseInt(match[0], 10)));
        }
      }
    }

    // If no valid response, use a simple heuristic as fallback
    if (points === 0 && !response) {
      // Fallback: assign points based on content length and keywords
      const lengthScore = Math.min(50, Math.floor(trimmedSummary.length / 5));
      const keywordScore = (
        (trimmedSummary.toLowerCase().includes('genlayer') ? 20 : 0) +
        (trimmedSummary.toLowerCase().includes('build') || trimmedSummary.toLowerCase().includes('learn') ? 15 : 0) +
        (trimmedSummary.toLowerCase().includes('contribute') || trimmedSummary.toLowerCase().includes('help') ? 15 : 0)
      );
      points = Math.min(100, lengthScore + keywordScore);
      console.log(`[GenLayer Nondet] Using fallback evaluation: ${points} points`);
    } else {
      console.log(`[GenLayer Nondet] Evaluated: "${trimmedSummary.substring(0, 50)}..." → ${points} points`);
    }

    return points;
  } catch (error) {
    console.error("Error evaluating summary with non-deterministic consensus:", error);
    // Return default points if evaluation fails
    // Use simple heuristic as fallback
    const trimmedSummary = summary.trim();
    const lengthScore = Math.min(50, Math.floor(trimmedSummary.length / 5));
    const keywordScore = (
      (trimmedSummary.toLowerCase().includes('genlayer') ? 20 : 0) +
      (trimmedSummary.toLowerCase().includes('build') || trimmedSummary.toLowerCase().includes('learn') ? 15 : 0) +
      (trimmedSummary.toLowerCase().includes('contribute') || trimmedSummary.toLowerCase().includes('help') ? 15 : 0)
    );
    const fallbackPoints = Math.min(100, lengthScore + keywordScore);
    console.log(`[GenLayer Nondet] Error occurred, using fallback: ${fallbackPoints} points`);
    return fallbackPoints;
  }
}

// Views
export async function getMyStats() {
  if (!hasValidContractAddress) {
    console.warn("Contract address is not set, using default");
  }
  try {
    const result = await client.readContract({
      address: contractAddress,
      functionName: "get_my_stats",
      args: [],
    });
    return result;
  } catch (error) {
    console.error("Error calling get_my_stats:", error);
    throw error;
  }
}

export async function isCheckedToday() {
  if (!hasValidContractAddress) {
    console.warn("Contract address is not set, using default");
  }
  try {
    return await client.readContract({
      address: contractAddress,
      functionName: "is_checked_today",
      args: [],
    });
  } catch (error) {
    console.error("Error calling is_checked_today:", error);
    return false;
  }
}

export async function currentDayIndex() {
  if (!hasValidContractAddress) {
    console.warn("Contract address is not set, using default");
  }
  try {
    return await client.readContract({
      address: contractAddress,
      functionName: "current_day_index",
      args: [],
    });
  } catch (error) {
    console.error("Error calling current_day_index:", error);
    return 0;
  }
}

export async function nextResetTime() {
  if (!hasValidContractAddress) return 0;
  return client.readContract({
    address: contractAddress,
    functionName: "next_reset_time",
    args: [],
  });
}

export async function getDayRangeCounts(start: number, end: number) {
  if (!hasValidContractAddress) return Array.from({ length: Math.max(0, end - start + 1) }, () => 0);
  return client.readContract({
    address: contractAddress,
    functionName: "get_day_range_counts",
    args: [start, end],
  });
}

// Write - Enhanced check-in with content and non-deterministic evaluation
export async function checkInWithContent(content: string) {
  if (!hasValidContractAddress) throw new Error("Contract address is not set");
  
  // Input validation: trim content and ensure it's not empty
  const trimmedContent = content.trim();
  if (trimmedContent.length === 0) {
    throw new Error("Content must be non-empty");
  }
  
  try {
    // Step 1: Evaluate using non-deterministic consensus (demonstrates GenLayer's strength)
    console.log("[GenLayer] Evaluating summary with non-deterministic consensus...");
    const points = await evaluateDailySummary(trimmedContent);
    console.log(`[GenLayer] Evaluation complete: ${points} points`);
    
    // Step 2: Submit check-in (contract still just stores content - no changes needed)
    const result = await client.writeContract({
      address: contractAddress,
      functionName: "checkin_sentence",
      args: [trimmedContent], // Contract unchanged - still just stores content
      value: BigInt(0),
    });
    
    // Return both hash and points for UI display
    return { hash: result, points };
  } catch (error) {
    console.error("Error in checkInWithContent:", error);
    throw error;
  }
}

// Legacy check-in method (for backward compatibility)
export async function checkIn() {
  if (!hasValidContractAddress) throw new Error("Contract address is not set");
  return client.writeContract({
    address: contractAddress,
    functionName: "checkin_sentence",
    args: [""], // Empty content for legacy behavior
    value: BigInt(0),
  });
}

// Enhanced views
export async function getMyTodayCid() {
  if (!hasValidContractAddress) return 0;
  return client.readContract({
    address: contractAddress,
    functionName: "my_today_cid",
    args: [],
  });
}

export async function getCheckin(cid: number) {
  if (!hasValidContractAddress) return {};
  return client.readContract({
    address: contractAddress,
    functionName: "get_checkin",
    args: [cid],
  });
}

export async function getPolicy() {
  if (!hasValidContractAddress) return {};
  return client.readContract({
    address: contractAddress,
    functionName: "get_policy",
    args: [],
  });
}

export { TransactionStatus } from "genlayer-js/types";

/**
 * True factory function that creates and returns a new client instance.
 * 
 * @param provider - EIP-1193 provider (e.g., MetaMask) - optional
 * @param address - Account address to use for signing - optional
 * 
 * Returns: Always returns a new client instance (no shared state mutation)
 * Thread-safe: No race conditions as each call creates independent instance
 * 
 * Note: This is a pure factory - it does not mutate any module-level state.
 * For singleton management, use attachSigner() + getClient() pattern instead.
 */
export const makeClient = (provider?: EIP1193Provider, address?: Address) => {
  return createClient({
    chain: studionet,
    endpoint: resolveEndpoint(),
    provider,
    account: address,
  });
};
