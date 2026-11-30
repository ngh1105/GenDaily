"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useGenlayerClient } from "./useGenlayerClient";
import { TransactionStatus } from "../lib/genlayer";
import { useAccount } from "wagmi";

const CONTRACT = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || "0x362DAaCBaca07c64E7C9fa32787A6c1F0001A076";

export function useCheckinAction() {
  const qc = useQueryClient();
  const { client, isReady } = useGenlayerClient();
  const { address } = useAccount();

  return useMutation({
    // Optional content param for enhanced contract; default to empty string for compatibility
    mutationFn: async (content: string = "") => {
      if (!client || !isReady) {
        throw new Error("Client not initialized");
      }
      
      // Use checkInWithContent which includes non-deterministic evaluation
      const { checkInWithContent } = await import("../lib/genlayer");
      const result = await checkInWithContent(content);
      
      // Return hash for compatibility
      return typeof result === 'string' ? result : result.hash;
    },
    onSuccess: (hash) => {
      qc.invalidateQueries({ queryKey: ["myStats", address, CONTRACT] });
      qc.invalidateQueries({ queryKey: ["checkedToday", CONTRACT, address] });
      qc.invalidateQueries({ queryKey: ["last7", address, CONTRACT] });
      qc.invalidateQueries({ queryKey: ["nextReset", address, CONTRACT] });
    },
    onError: (error) => {
      console.error("Error in useCheckinAction:", error);
    },
  });
}

