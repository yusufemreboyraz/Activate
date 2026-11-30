import { deleteExcuseAction } from '@/app/(app)/office-hours/actions';
import type { Locale } from '@/lib/i18n';

// A small "delete excuse" button. The server checks who may delete.
export function ExcuseDelete({ id, next, label }: { id: string; next: string; label: string; locale: Locale }) {
  return (
    <form action={deleteExcuseAction} className="excuse-del">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="next" value={next} />
      <button type="submit" className="linkbtn" aria-label={label} title={label}>×</button>
    </form>
  );
}
