export const type = 'ai.loop';

const DEFAULT_REVIEW_PROMPT =
  'You are a strict senior code reviewer. Review the code below against the task. ' +
  'If it is correct and good enough, reply with the single word APPROVED on the first line. ' +
  'Otherwise reply with CHANGES NEEDED on the first line, then a short numbered list of concrete fixes.';

// حلقة تعاون: كاتب يكتب، مراجع يراجع، ويكرروا لحد الموافقة أو أقصى عدد لفات
export async function execute(
  { task, writer, reviewer, maxRounds = 3, reviewPrompt = DEFAULT_REVIEW_PROMPT },
  ctx
) {
  if (!task || !writer?.type || !reviewer?.type) {
    throw new Error('ai.loop: "task", "writer.type" and "reviewer.type" are required');
  }
  const { type: wType, ...wOpts } = writer;
  const { type: rType, ...rOpts } = reviewer;

  let draft = (await ctx.run(wType, { ...wOpts, prompt: task })).output;
  const history = [];

  for (let round = 1; round <= maxRounds; round++) {
    const review = (
      await ctx.run(rType, {
        ...rOpts,
        prompt: `${reviewPrompt}\n\nTASK:\n${task}\n\nCODE:\n${draft}`,
      })
    ).output;
    const approved = review.trim().toUpperCase().startsWith('APPROVED');
    history.push({ round, approved, review });
    if (approved || round === maxRounds) {
      return { output: draft, approved, rounds: round, history };
    }
    draft = (
      await ctx.run(wType, {
        ...wOpts,
        prompt: `${task}\n\nYour previous version:\n${draft}\n\nReviewer notes:\n${review}\n\nFix every issue and return the full improved version only.`,
      })
    ).output;
  }
}
