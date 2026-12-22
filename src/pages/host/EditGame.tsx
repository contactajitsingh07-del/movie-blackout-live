import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Download, Eye, FileUp, Library, Lock, Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { downloadText } from '@/lib/csv';
import { exportQuestionSet, parseQuestionSet, questionMatchesGame, questionSchema, type QuestionData } from '@/lib/validation';
import type { QuestionRow } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Panel } from '@/components/ui/panel';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { FullPageSpinner, StatusScreen } from '@/components/ui/status-screen';
import { TopBar } from '@/components/layout/top-bar';
import { SettingsFields, useSettingsForm, type SettingsValues } from '@/components/host/settings-fields';
import { QuestionList } from '@/components/host/question-list';
import { EMPTY_REBUS_QUESTION, EMPTY_QUESTION, QuestionEditor, toInput } from '@/components/host/question-editor';
import { PreviewDialog } from '@/components/host/preview-dialog';
import { BankPicker } from '@/components/host/bank-picker';

export default function EditGame() {
  const { gameId } = useParams<{ gameId: string }>();
  const game = useQuery({ queryKey: ['game', gameId], queryFn: () => api.getGame(gameId!) });
  if (game.isLoading) return <FullPageSpinner label="Loading game" />;
  if (game.isError || !game.data)
    return (
      <StatusScreen icon={<AlertTriangle className="size-7" />} title="Game not found" tone="error" actions={<Button asChild><Link to="/host">Your games</Link></Button>}>
        {describeError(game.error)}
      </StatusScreen>
    );
  return <Editor key={game.data.id} gameId={game.data.id} />;
}

function Editor({ gameId }: { gameId: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const game = useQuery({ queryKey: ['game', gameId], queryFn: () => api.getGame(gameId) });
  const questions = useQuery({ queryKey: ['game-questions', gameId], queryFn: () => api.listGameQuestions(gameId) });
  const validation = useQuery({ queryKey: ['validate', gameId], queryFn: () => api.validateGame(gameId) });
  const g = game.data!;
  const rebus = g.game_type === 'rebus';
  const locked = !['draft', 'lobby'].includes(g.status);

  const settings = useSettingsForm(g.settings as Partial<SettingsValues>);
  const [title, setTitle] = useState(g.title);
  const [description, setDescription] = useState(g.description ?? '');
  const detailsDirty = title !== g.title || description !== (g.description ?? '');
  const dirty = settings.formState.isDirty || detailsDirty;

  const [editing, setEditing] = useState<{ row: QuestionRow | null } | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const [toDelete, setToDelete] = useState<QuestionRow | null>(null);
  const [bankOpen, setBankOpen] = useState(false);
  const [bankSel, setBankSel] = useState<string[]>([]);
  const [importErrors, setImportErrors] = useState<string[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bank = useQuery({ queryKey: ['bank'], queryFn: api.listBank, enabled: bankOpen });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['game-questions', gameId] });
    void qc.invalidateQueries({ queryKey: ['validate', gameId] });
    void qc.invalidateQueries({ queryKey: ['game', gameId] });
  };
  const onError = (e: unknown) => toast.error(describeError(e));

  const saveDetails = settings.handleSubmit(async (values) => {
    if (!title.trim()) return toast.error('Give the game a title.');
    try {
      await api.updateGame(gameId, { title: title.trim(), description: description.trim() || null, settings: values });
      settings.reset(values);
      toast.success('Settings saved');
      refresh();
    } catch (e) {
      onError(e);
    }
  });

  const reorder = useMutation({
    mutationFn: (ids: string[]) => api.reorderQuestions(gameId, ids),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: ['game-questions', gameId] });
      const prev = qc.getQueryData<QuestionRow[]>(['game-questions', gameId]);
      if (prev) qc.setQueryData(['game-questions', gameId], ids.map((id) => prev.find((q) => q.id === id)!));
      return { prev };
    },
    onError: (e, _ids, ctx) => {
      if (ctx?.prev) qc.setQueryData(['game-questions', gameId], ctx.prev);
      onError(e);
    },
    onSuccess: () => toast.success('Order saved'),
    onSettled: refresh,
  });
  const duplicate = useMutation({ mutationFn: (q: QuestionRow) => api.duplicateQuestion(q.id), onSuccess: () => { toast.success('Question duplicated'); refresh(); }, onError });
  const remove = useMutation({ mutationFn: (q: QuestionRow) => api.deleteQuestion(q.id), onSuccess: () => { toast.success('Question deleted'); setToDelete(null); refresh(); }, onError });
  const toBank = useMutation({ mutationFn: (q: QuestionRow) => api.saveQuestionToBank(q.id), onSuccess: () => toast.success('Saved to your question bank'), onError });
  const addFromBank = useMutation({
    mutationFn: () => api.addBankQuestions(gameId, bankSel),
    onSuccess: (n) => { toast.success(`Added ${n} question${n === 1 ? '' : 's'}`); setBankOpen(false); setBankSel([]); refresh(); },
    onError,
  });
  const openLobby = useMutation({
    mutationFn: () => api.openLobby(gameId),
    onSuccess: () => navigate(`/host/games/${gameId}/lobby`),
    onError,
  });

  async function saveQuestion(data: QuestionData) {
    try {
      if (editing?.row) await api.updateGameQuestion(editing.row.id, data);
      else await api.insertGameQuestion(gameId, data as Omit<QuestionRow, 'id'>, (questions.data?.length ?? 0) + 1);
      toast.success(editing?.row ? 'Question saved' : 'Question added');
      refresh();
    } catch (e) {
      onError(e);
      throw e;
    }
  }

  async function importFile(file: File) {
    try {
      const res = parseQuestionSet(await file.text());
      if (!res.ok) return setImportErrors(res.errors);
      if (res.questions.some((q) => !questionMatchesGame(q, g.game_type))) {
        return setImportErrors([`Choose a question set for ${rebus ? 'Rebus Puzzles' : 'Movie Blackout'}.`]);
      }
      let pos = questions.data?.length ?? 0;
      for (const q of res.questions) await api.insertGameQuestion(gameId, q as Omit<QuestionRow, 'id'>, ++pos);
      toast.success(`Imported ${res.questions.length} question${res.questions.length === 1 ? '' : 's'}`);
    } catch (e) {
      onError(e);
    } finally {
      refresh();
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  function exportFile() {
    const data = (questions.data ?? []).map((q) => questionSchema.parse(toInput(q)));
    downloadText(`${g.title.replace(/[^\w-]+/g, '-').toLowerCase() || 'questions'}.json`, exportQuestionSet(data), 'application/json');
  }

  const issueMap = useMemo(() => {
    const m = new Map<number, string[]>();
    for (const i of validation.data?.issues ?? []) if (i.position !== null) m.set(i.position, [...(m.get(i.position) ?? []), i.message]);
    return m;
  }, [validation.data]);
  const gameIssues = (validation.data?.issues ?? []).filter((i) => i.position === null);
  const issueCount = validation.data?.issues.length ?? 0;

  return (
    <div className="min-h-[100dvh]">
      <TopBar brandTo="/host">
        <Button asChild variant="ghost" size="sm"><Link to="/host">Your games</Link></Button>
      </TopBar>
      <main className="mx-auto grid max-w-7xl gap-6 px-4 pb-24 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-fog">{g.status === 'lobby' ? 'Lobby is open — players can join while you edit' : 'Draft'}</p>
            <h1 className="display text-5xl font-black sm:text-6xl">{g.title}</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setPreview(0)} disabled={!questions.data?.length}>
              <Eye className="size-4" aria-hidden /> Preview game
            </Button>
            {g.status === 'draft' ? (
              <Button onClick={() => openLobby.mutate()} loading={openLobby.isPending} disabled={dirty}>
                Open lobby
              </Button>
            ) : g.status === 'lobby' ? (
              <Button asChild><Link to={`/host/games/${gameId}/lobby`}>Back to lobby</Link></Button>
            ) : null}
          </div>
        </div>

        {locked && (
          <Panel className="flex items-center gap-3 p-4 text-amber">
            <Lock className="size-5 shrink-0" aria-hidden />
            This game has started, so its questions, answers and scoring are locked. Make changes in a new game.
          </Panel>
        )}

        <div aria-live="polite">
          {issueCount > 0 ? (
            <Panel className="flex items-start gap-3 p-4 text-wrong" data-testid="validation-issues">
              <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
              <div>
                <p className="font-semibold">{issueCount} problem{issueCount === 1 ? '' : 's'} must be fixed before the game can start.</p>
                {gameIssues.map((i) => <p key={i.field}>{i.message}</p>)}
              </div>
            </Panel>
          ) : validation.data ? (
            <p className="flex items-center gap-2 text-correct"><CheckCircle2 className="size-5" aria-hidden /> All {validation.data.question_count} questions are ready.</p>
          ) : null}
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr] lg:items-start">
          <Panel className="grid gap-4 p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="display text-3xl font-extrabold">Questions <span className="text-mist">({questions.data?.length ?? 0})</span></h2>
              {!locked && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => setEditing({ row: null })}><Plus className="size-4" aria-hidden /> New question</Button>
                  <Button size="sm" variant="secondary" onClick={() => setBankOpen(true)}><Library className="size-4" aria-hidden /> From bank</Button>
                  <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}><FileUp className="size-4" aria-hidden /> Import JSON</Button>
                  <Button size="sm" variant="ghost" onClick={exportFile} disabled={!questions.data?.length}><Download className="size-4" aria-hidden /> Export JSON</Button>
                  <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" aria-label="Import questions from JSON" onChange={(e) => e.target.files?.[0] && void importFile(e.target.files[0])} />
                </div>
              )}
            </div>
            {!locked && <p className="text-sm text-fog">Drag the handle, or focus it and use the arrow keys, to change the order. Order is saved instantly.</p>}
            {questions.isLoading ? (
              <FullPageSpinner label="Loading questions" />
            ) : questions.data?.length ? (
              <QuestionList
                questions={questions.data}
                issues={issueMap}
                locked={locked}
                onReorder={(ids) => reorder.mutate(ids)}
                onEdit={(row) => setEditing({ row })}
                onPreview={(row) => setPreview(questions.data!.findIndex((q) => q.id === row.id))}
                onDuplicate={(row) => duplicate.mutate(row)}
                onDelete={(row) => setToDelete(row)}
                onSaveToBank={(row) => toBank.mutate(row)}
              />
            ) : (
              <div className="grid justify-items-start gap-2 rounded-xl bg-white/[0.03] p-6">
                <p className="font-semibold">No questions yet.</p>
                <p className="text-mist">Add a new question, pick from the bank, or import a JSON file.</p>
              </div>
            )}
          </Panel>

          <Panel className="grid gap-5 p-4 sm:p-6 lg:sticky lg:top-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="display text-3xl font-extrabold">Game settings</h2>
              <span className={dirty ? 'text-sm font-semibold text-amber' : 'text-sm text-fog'} aria-live="polite" data-testid="save-state">
                {dirty ? 'Unsaved changes' : 'All changes saved'}
              </span>
            </div>
            <Field label="Title" htmlFor="g-title">
              <Input id="g-title" value={title} onChange={(e) => setTitle(e.target.value)} disabled={locked} maxLength={120} />
            </Field>
            <Field label="Description" htmlFor="g-desc">
              <Textarea id="g-desc" value={description} onChange={(e) => setDescription(e.target.value)} disabled={locked} maxLength={500} />
            </Field>
            <SettingsFields form={settings} disabled={locked} />
            {!locked && (
              <Button onClick={saveDetails} disabled={!dirty} loading={settings.formState.isSubmitting}>
                Save settings
              </Button>
            )}
          </Panel>
        </div>
      </main>

      <QuestionEditor
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        initial={editing?.row ? toInput(editing.row) : rebus ? EMPTY_REBUS_QUESTION : EMPTY_QUESTION}
        onSave={saveQuestion}
        gameId={gameId}
        defaultTimer={g.settings.default_timer_seconds}
        title={editing?.row ? `Edit question ${(questions.data?.findIndex((q) => q.id === editing.row!.id) ?? 0) + 1}` : 'New question'}
      />
      <PreviewDialog
        open={preview !== null}
        onOpenChange={(o) => !o && setPreview(null)}
        questions={questions.data ?? []}
        startIndex={preview ?? 0}
        defaultTimer={g.settings.default_timer_seconds}
        hintsEnabled={g.settings.hints_enabled}
      />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Delete this question?"
        description={`“${toDelete?.movie_title}” will be removed from this game. The question bank is not affected.`}
        confirmLabel="Delete question"
        destructive
        loading={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete)}
      />
      <Dialog open={bankOpen} onOpenChange={setBankOpen} title="Add from the question bank" description="Selected questions are copied to the end of this game." wide>
        {bank.isLoading ? <FullPageSpinner /> : <BankPicker bank={(bank.data ?? []).filter((q) => questionMatchesGame(q, g.game_type))} selected={bankSel} onChange={setBankSel} rebus={rebus} />}
        <div className="mt-4 flex justify-end">
          <Button onClick={() => addFromBank.mutate()} disabled={!bankSel.length} loading={addFromBank.isPending}>
            Add {bankSel.length || ''} question{bankSel.length === 1 ? '' : 's'}
          </Button>
        </div>
      </Dialog>
      <Dialog open={!!importErrors} onOpenChange={(o) => !o && setImportErrors(null)} title="Import failed" description="Nothing was imported. Fix these problems in the file and try again.">
        <ul className="grid list-disc gap-1 pl-5 text-wrong">
          {importErrors?.map((e) => <li key={e}>{e}</li>)}
        </ul>
      </Dialog>
    </div>
  );
}
