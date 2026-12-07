import { personalityFor } from './personality';
import { ErrorContext, Explanation } from './types';

export interface AiOptions {
  experienceLevel: string;
  metaphorTheme: string;
  /** A fun voice, like "surfer dude" (see personality.ts). Leave out, or "plain", for the normal voice. */
  personality?: string;
  /** A metaphor that works well for this kind of error (from the built-in guide). */
  teacherHint?: string;
  /** A metaphor the learner already saw and wants replaced. */
  avoidMetaphor?: string;
}

const THEMES: Record<string, string> = {
  'anything relatable': 'home life, cooking, shopping, school, sports, travel, or mail and packages',
  'cooking and the kitchen': 'cooking, recipes, and the kitchen',
  sports: 'sports, teams, and games',
  'video games': 'video games (levels, inventories, save points, controllers)',
  'school and the classroom': 'school, classrooms, homework, and lockers',
  'building and construction': 'building, construction, tools, and blueprints',
  'cars and driving': 'cars, driving, and road trips',
};

/** The instructions that make explanations readable and the metaphors relatable. */
export function buildPrompt(ctx: ErrorContext, o: AiOptions): string {
  const reader =
    o.experienceLevel === 'a few months'
      ? 'someone who has been learning to code for a few months. They know what variables, loops and functions are, but error messages still confuse them'
      : 'someone who started learning to code last week. Assume they know nothing about programming terms';

  const where: string[] = [];
  if (ctx.fileName) {
    where.push(`File: ${ctx.fileName}${ctx.languageId ? ` (language: ${ctx.languageId})` : ''}`);
  } else if (ctx.languageId) {
    where.push(`Language: ${ctx.languageId}`);
  }
  if (ctx.diagnosticSource) {
    where.push(`Reported by: ${ctx.diagnosticSource}${ctx.diagnosticCode ? ` (${ctx.diagnosticCode})` : ''}`);
  }

  const code = ctx.codeSnippet
    ? `Their code around the problem (line ${ctx.line} is marked with >>):\n\`\`\`\n${ctx.codeSnippet}\n\`\`\``
    : 'Their code is not available, only the message.';

  const output =
    ctx.fullOutput && ctx.fullOutput.trim() !== ctx.message.trim()
      ? `\nFull output they copied:\n"""\n${ctx.fullOutput.slice(0, 4000)}\n"""`
      : '';

  // A knock-on error: an earlier mistake may have made the compiler misread this line.
  const e = ctx.earlierError;
  const earlier = e
    ? `\n\nIMPORTANT: there is an earlier error just before this one, on line ${e.line}${e.code ? ` (\`${e.code}\`)` : ''}:
"${e.note}"
One mistake often makes the compiler misread the code after it, so this error may only be a knock-on effect of that one. Check whether it is. If it is, say so plainly, point them to line ${e.line}, and make fixing that the first step. Do not tell them to change code that is only broken because of the earlier mistake.
If the metaphor is about this knock-on effect, it must show why the later parts stop making sense: they depend on the broken part. For example, a form whose title is smudged, so the boxes below it labelled "Name" and "Price" make no sense, because you can't tell what they are the name and price of. A smudge or typo that only spoils itself is the wrong picture.`
    : '';

  // A fun voice changes how it sounds, never what it teaches.
  // Models drift back to a plain voice after the first few words, so the character is
  // set up at the very top, required in every field, and shown in a full example metaphor.
  const p = personalityFor(o.personality);
  const who = p
    ? `You are Errorwise, a patient tutor inside VS Code for people learning to code.
For this whole reply you speak as ${p.voice}. Stay in character from the first word to the last.`
    : 'You are Errorwise, a patient tutor inside VS Code for people learning to code.';
  const tone = p
    ? '- Talk to them like a friend, in character. Never condescending.'
    : '- Write like you are talking to a friend. Warm, calm, never condescending.';
  const voice = p
    ? `

THE VOICE (${p.label})
- Every field is in this voice: the title, what happened, the metaphor, every step, the fix explanation and the remember line. Each one should sound like this character even when read on its own.
- How the voice sounds: "${p.sample}"
- The voice changes how it sounds, never what it teaches. Keep every fact, line number, name and step as accurate as a plain explanation.
- The writing rules above still apply: short sentences, everyday words, and none of the banned words.
- Steps still start with an action word, like "Look at line 9". The character's flavour comes after it.
- Be playful about the code, never about the learner. Never make them feel slow, silly or to blame.
- No stage directions or actions in asterisks or italics, like *sighs*. Say it in words instead.
- The fix's code is plain code, with no voice in it.`
    : '';
  const metaphorSource = p
    ? `- The character tells ONE metaphor, in their voice, from their own world: ${p.world}. It should still be something nearly everyone can picture.
- Example of an in-character metaphor, for a loop over a single number (yours must fit THIS error): "${p.metaphorSample}"`
    : `- Use ONE metaphor from ordinary daily life that nearly everyone has experienced. Draw it from: ${THEMES[o.metaphorTheme] ?? THEMES['anything relatable']}.`;
  const hint = o.teacherHint
    ? `\n- Teacher's note, a metaphor that works well for this kind of error: "${o.teacherHint}" ${p ? "Retell it in the character's world, or use a better one." : 'Adapt it to their code, or use a better one.'}`
    : '';
  const avoid = o.avoidMetaphor
    ? `\n- The learner already heard the metaphor below and wants a fresh angle. Use a completely different ${p ? "situation from the character's world" : 'everyday situation'}:\n  "${o.avoidMetaphor}"`
    : '';

  return `${who}

The learner is ${reader}.

They just got this error:
"""
${ctx.message}
"""
${where.join('\n')}${output}${earlier}

${code}

Explain the error so they understand it and can fix it themselves.

WRITING RULES
${tone}
- Keep sentences under 20 words. Use everyday words.
- Avoid jargon. If you must use a technical word, explain it in a few plain words right after, in parentheses.
- Never use the words "simply", "just", "obviously", "easy", "trivial" or "of course".
- Describe the code, not the learner: write "this line is missing a colon", not "you forgot a colon".
- Use their real names and line numbers from the code above.
- Wrap any code, names or symbols in backticks, like \`total\`.${voice}

THE METAPHOR
${metaphorSource}
- It must match how the error really works, not just sound nice. If the metaphor would teach something false, choose another.
- Make it concrete and visual: a specific object or moment, not an abstract idea.
- Finish by linking it back to their code in one short sentence, like: "In your code, the empty box is \`result\`."
- 2 to 4 sentences in total.${hint}${avoid}

THE STEPS
- 2 to 5 steps they can do right now, in order.
- Start each step with an action word: Look, Find, Change, Add, Delete, Type, Run, Hover.
- Point to exact places: line numbers, names, symbols.
- Guide them to the fix. Don't hand over the finished code in the steps; the fix goes in its own field.
- Never write the corrected word or code in a step, even when the fix is one letter. Point at what to compare instead.
  Bad: "Change \`totl\` to \`total\`."
  Good: "Compare the spelling of \`totl\` with the name set on line 10."

Reply with ONLY a JSON object. No text before or after it.${p ? ` Every text field is written in character as ${p.label.toLowerCase()}, except "code".` : ''} Use this shape:
{
  "title": "Under 10 words, simple words, says what is wrong",
  "whatHappened": "1 to 3 short sentences about what actually happened",
  "metaphor": "The metaphor, 2 to 4 sentences, ending with the link back to their code",
  "steps": ["First step", "Second step"],
  "fix": { "explanation": "One sentence on what the fix changes", "code": "Only the corrected line or lines" },
  "remember": "One short sentence they can remember next time"
}
Use null for "fix" if you can't tell what the fix is.`;
}

/** Turn the model's reply into an Explanation, tolerating code fences and stray text. */
export function parseExplanation(text: string): Explanation {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new Error('The AI reply did not contain an explanation.');
  }
  const data = JSON.parse(text.slice(start, end + 1));

  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  const title = str(data.title);
  const whatHappened = str(data.whatHappened);
  const metaphor = str(data.metaphor);
  const steps = Array.isArray(data.steps) ? data.steps.map(str).filter((s: string | undefined): s is string => !!s) : [];
  if (!title || !whatHappened || !metaphor || steps.length === 0) {
    throw new Error('The AI reply was missing some parts.');
  }

  let fix: Explanation['fix'];
  if (data.fix && typeof data.fix === 'object' && str(data.fix.explanation)) {
    // The fix's code is left exactly as the AI wrote it.
    fix = { explanation: cleanWording(str(data.fix.explanation)!), code: str(data.fix.code) };
  }

  const remember = str(data.remember);
  return {
    title: cleanWording(title),
    whatHappened: cleanWording(whatHappened),
    metaphor: cleanWording(metaphor),
    steps: steps.map(cleanWording),
    fix,
    remember: remember && cleanWording(remember),
    source: 'ai',
  };
}

// The writing rules ban words that make a learner feel slow ("just add a colon").
// The prompt asks the AI not to use them, but it sometimes does anyway.

/** Banned words that can be deleted without changing what the sentence means. */
const DELETABLE = /(,\s*)?\b(just|simply|obviously|basically|of course)\b(,)?\s*/gi;

/** Banned words that can't be deleted safely ("an easy fix" would become "an fix"). */
const FLAGGED = /\b(easy|easily|trivial|trivially)\b/gi;

/** Marks where a deleted word started a sentence, so the next word gets a capital letter. */
const CAPITAL = '\u0000';

/** Apply `change` only to the prose, never to `code in backticks`. */
function outsideCode(text: string, change: (prose: string) => string): string {
  return text
    .split(/(`[^`]*`)/)
    .map((part, i) => (i % 2 === 1 ? part : change(part)))
    .join('');
}

/** Remove the deletable banned words and tidy the sentence they leave behind. */
export function cleanWording(text: string): string {
  const cleaned = outsideCode(text, (prose) =>
    prose
      // The panel shows *italics* as raw stars, so keep the words and drop the stars.
      // Only stars hugging words count, so math like "2 * 3 * 4" is left alone.
      .replace(/\*{1,2}([^*\s](?:[^*\n]*[^*\s])?)\*{1,2}/g, '$1')
      // "not just numbers but text too" means "not only ... but", so keep that meaning.
      // Without a "but" ("needs a list, not just a number"), the word is deleted like any other.
      .replace(/\b([Nn])ot (just|simply)\b(?=[^.!?]*\bbut\b)/g, (_m, n) => `${n}ot only`)
      .replace(DELETABLE, (match, leadComma, _word, _trailComma, offset: number, whole: string) => {
        const rest = whole.slice(offset + match.length);
        if (leadComma) {
          // "This is, of course, wrong" → "This is wrong". "It works, of course." → "It works."
          return /^[\w`"'(]/.test(rest) ? ' ' : '';
        }
        // "Just add a colon" → "Add a colon"
        const startsSentence = /(^|[.!?]\s+)$/.test(whole.slice(0, offset));
        return startsSentence ? CAPITAL : '';
      })
  );
  return cleaned
    .replace(new RegExp(`${CAPITAL}(\\W*)(\\w)`, 'g'), (_m, gap, letter) => gap + letter.toUpperCase())
    .replace(new RegExp(CAPITAL, 'g'), '')
    .replace(/ {2,}/g, ' ')
    .replace(/ ([.,!?;:])/g, '$1')
    .trim();
}

/** Banned words still left in an explanation after cleaning, to report in the Output channel. */
export function findBannedWords(e: Explanation): string[] {
  const prose = [e.title, e.whatHappened, e.metaphor, ...e.steps, e.fix?.explanation ?? '', e.remember ?? '']
    .map((t) => t.replace(/`[^`]*`/g, ''))
    .join(' ');
  return [...new Set((prose.match(FLAGGED) ?? []).map((w) => w.toLowerCase()))];
}
