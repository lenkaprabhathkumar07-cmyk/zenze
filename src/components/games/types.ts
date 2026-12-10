import type { CustomerProductTaskItem, CustomerProductTaskSession } from '../../shared/types';

export interface GameModuleProps {
  slug: string;
  taskApiBase?: string;
  shareFallbackPath?: string;
  sessionKey: string;
  customerToken?: string | null;
  task: CustomerProductTaskItem;
  onSessionUpdate: (session: CustomerProductTaskSession) => void;
  onResetChallenge: () => Promise<void>;
  resetting: boolean;
}
