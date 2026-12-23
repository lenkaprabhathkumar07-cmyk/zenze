import React from 'react';
import { X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { CustomerAuthForm } from './CustomerAuthForm';

export function CustomerAuthModal() {
  const { authModalOpen, setAuthModalOpen, navigate } = useStore();

  if (!authModalOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-md my-auto max-h-[92dvh] overflow-y-auto bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] rounded-xl p-5 sm:p-8 shadow-2xl relative">
        <button
          type="button"
          onClick={() => setAuthModalOpen(false)}
          aria-label="Close login dialog"
          className="absolute top-3.5 right-3.5 min-h-[40px] min-w-[40px] flex items-center justify-center p-2 text-[#6B6862] hover:text-[#141413] dark:text-[#A39F97] dark:hover:text-[#F5F3EE] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <CustomerAuthForm
          variant="modal"
          onSuccess={() => {
            setAuthModalOpen(false);
            const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
            if (currentPath === '/') {
              navigate('/style-select', { replace: true });
            }
          }}
        />
      </div>
    </div>
  );
}
