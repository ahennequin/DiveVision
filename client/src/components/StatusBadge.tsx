import { CircleCheck, Clock, Sparkles, TriangleAlert, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';

import type { PhotoStatus } from '@/lib/photos';

import { Badge, type BadgeTone } from './Badge';

const LOOK: Record<PhotoStatus, { icon: LucideIcon; tone: BadgeTone }> = {
  pending: { icon: Clock, tone: 'neutral' },
  processing: { icon: Sparkles, tone: 'neutral' },
  completed: { icon: CircleCheck, tone: 'neutral' },
  failed: { icon: TriangleAlert, tone: 'failed' },
};

/** The Photo Status as a chip (its colours come from the look, not from here). */
export function StatusBadge({ status }: { status: PhotoStatus }) {
  const { t } = useTranslation();
  const { icon, tone } = LOOK[status];
  return (
    <Badge icon={icon} tone={tone}>
      {t(`status.${status}`)}
    </Badge>
  );
}
