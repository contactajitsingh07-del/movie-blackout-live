import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AlertTriangle, BookmarkPlus, Copy, Eye, GripVertical, Pencil, Trash2 } from 'lucide-react';
import { imageUrl } from '@/lib/images';
import { cn } from '@/lib/cn';
import type { QuestionRow } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { IndustryBadge } from '@/components/game/badges';

export function QuestionList({
  questions,
  issues,
  locked,
  onReorder,
  onEdit,
  onPreview,
  onDuplicate,
  onDelete,
  onSaveToBank,
}: {
  questions: QuestionRow[];
  issues: Map<number, string[]>;
  locked: boolean;
  onReorder: (ids: string[]) => void;
  onEdit: (q: QuestionRow) => void;
  onPreview: (q: QuestionRow) => void;
  onDuplicate: (q: QuestionRow) => void;
  onDelete: (q: QuestionRow) => void;
  onSaveToBank: (q: QuestionRow) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = (ev: DragEndEvent) => {
    const { active, over } = ev;
    if (!over || active.id === over.id) return;
    const from = questions.findIndex((q) => q.id === active.id);
    const to = questions.findIndex((q) => q.id === over.id);
    onReorder(arrayMove(questions, from, to).map((q) => q.id));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{
        screenReaderInstructions: {
          draggable: 'To move a question, press space or enter, use the arrow keys to move it, then press space or enter again to drop it.',
        },
      }}
    >
      <SortableContext items={questions.map((q) => q.id)} strategy={verticalListSortingStrategy}>
        <ol className="grid gap-2" data-testid="question-list">
          {questions.map((q, i) => (
            <SortableRow
              key={q.id}
              q={q}
              index={i}
              problems={issues.get(i + 1) ?? []}
              locked={locked}
              onEdit={onEdit}
              onPreview={onPreview}
              onDuplicate={onDuplicate}
              onDelete={onDelete}
              onSaveToBank={onSaveToBank}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({
  q,
  index,
  problems,
  locked,
  onEdit,
  onPreview,
  onDuplicate,
  onDelete,
  onSaveToBank,
}: {
  q: QuestionRow;
  index: number;
  problems: string[];
  locked: boolean;
  onEdit: (q: QuestionRow) => void;
  onPreview: (q: QuestionRow) => void;
  onDuplicate: (q: QuestionRow) => void;
  onDelete: (q: QuestionRow) => void;
  onSaveToBank: (q: QuestionRow) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: q.id, disabled: locked });
  const thumb = imageUrl({ source: q.image_source, path: q.image_path });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'solid-panel grid grid-cols-[auto_auto_1fr] items-center gap-3 rounded-xl p-2.5 sm:grid-cols-[auto_auto_1fr_auto]',
        isDragging && 'relative z-10 ring-2 ring-cyan',
        problems.length && 'ring-1 ring-wrong/60',
      )}
      data-testid="question-row"
    >
      <button
        type="button"
        className="grid h-12 w-7 cursor-grab place-items-center rounded-md text-fog hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
        aria-label={`Reorder question ${index + 1}`}
        disabled={locked}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-5" />
      </button>
      <div className="relative h-12 w-24 overflow-hidden rounded-lg bg-charcoal ring-1 ring-white/10">
        {thumb ? <img src={thumb} alt="" className="size-full object-cover" loading="lazy" /> : <span className="grid size-full place-items-center px-1 text-center text-[10px] leading-tight text-fog">{q.meme_format}</span>}
        <span className="display absolute top-0.5 left-1 text-lg font-black text-white drop-shadow">{index + 1}</span>
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate font-semibold">{q.movie_title}</p>
          <span className="scale-75 origin-left"><IndustryBadge industry={q.industry} /></span>
        </div>
        <p className="truncate text-sm text-fog">
          {q.meme_format}, {q.difficulty}, {q.base_points} pts{q.time_limit_seconds ? `, ${q.time_limit_seconds}s` : ''}
        </p>
        {problems.length > 0 && (
          <p className="flex items-center gap-1 text-sm text-wrong">
            <AlertTriangle className="size-4" aria-hidden /> {problems.join(' ')}
          </p>
        )}
      </div>
      <div className="col-span-3 flex flex-wrap justify-end gap-1 sm:col-span-1">
        <Button type="button" variant="ghost" size="sm" onClick={() => onPreview(q)} aria-label={`Preview question ${index + 1}`}>
          <Eye className="size-4" aria-hidden /> <span className="sm:sr-only lg:not-sr-only">Preview</span>
        </Button>
        {!locked && (
          <>
            <Button type="button" variant="ghost" size="sm" onClick={() => onEdit(q)} aria-label={`Edit question ${index + 1}`}>
              <Pencil className="size-4" aria-hidden /> <span className="sm:sr-only lg:not-sr-only">Edit</span>
            </Button>
            <Button type="button" variant="ghost" size="icon" onClick={() => onDuplicate(q)} aria-label={`Duplicate question ${index + 1}`}>
              <Copy className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" onClick={() => onSaveToBank(q)} aria-label={`Save question ${index + 1} to your question bank`}>
              <BookmarkPlus className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" onClick={() => onDelete(q)} aria-label={`Delete question ${index + 1}`}>
              <Trash2 className="size-4 text-wrong" />
            </Button>
          </>
        )}
      </div>
    </li>
  );
}
