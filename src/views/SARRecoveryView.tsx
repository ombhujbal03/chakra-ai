import React from 'react';
import { useChakraGlobal } from '../context/ChakraGlobalContext';
import { PostLandfallSARModule } from '../components/PostLandfallSARModule';
import { ScanSearch } from 'lucide-react';

export const SARRecoveryView: React.FC = () => {
  const { currentStorm, navigateTo } = useChakraGlobal();

  if (!currentStorm) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[#F0F9FF] border border-[#BAE6FD] mx-auto flex items-center justify-center">
          <ScanSearch className="w-6 h-6 text-[#0284C7]" />
        </div>
        <h2 className="text-lg font-extrabold text-slate-900">
          No Active Post-Landfall SAR Tasking
        </h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Select a historical cyclone from the Archive to inspect Sentinel-1 SAR damage segmentation and run a post-landfall Search &amp; Rescue drill.
        </p>
        <button
          type="button"
          onClick={() => navigateTo('/archive')}
          className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
        >
          Open Past Cyclones Archive
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PostLandfallSARModule storm={currentStorm} />
    </div>
  );
};
