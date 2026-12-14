/**
 * The goal-setting method, rules and motivation behind the Goals page. Everything here comes from
 * Jim Rohn and Brian Tracy only — the steps are in our own words, the quotes are their short lines.
 */

export type Quote = { text: string; by: "Jim Rohn" | "Brian Tracy" };

export const QUOTES: Quote[] = [
  { text: "Either you run the day, or the day runs you.", by: "Jim Rohn" },
  { text: "Goals are the fuel in the furnace of achievement.", by: "Brian Tracy" },
  { text: "Discipline is the bridge between goals and accomplishment.", by: "Jim Rohn" },
  { text: "Every minute you spend in planning saves ten minutes in execution.", by: "Brian Tracy" },
  { text: "Don’t start your day until you have it finished.", by: "Jim Rohn" },
  { text: "If you have to eat two frogs, eat the ugliest one first.", by: "Brian Tracy" },
  { text: "Success is nothing more than a few simple disciplines, practiced every day.", by: "Jim Rohn" },
  { text: "Successful people are simply those with successful habits.", by: "Brian Tracy" },
  { text: "Reasons come first, answers come second.", by: "Jim Rohn" },
  { text: "Decide upon your major definite purpose in life and then organize all your activities around it.", by: "Brian Tracy" },
  { text: "Motivation is what gets you started. Habit is what keeps you going.", by: "Jim Rohn" },
  { text: "Work harder on yourself than you do on your job.", by: "Jim Rohn" },
];

/** The same quote all day, a new one tomorrow. */
export function quoteOfTheDay(now: Date) {
  const day = Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 864e5);
  return QUOTES[((day % QUOTES.length) + QUOTES.length) % QUOTES.length];
}

/** Brian Tracy's seven steps for setting and reaching a goal. */
export const TRACY_STEPS: { title: string; how: string }[] = [
  { title: "Decide exactly what you want", how: "Be specific. A clear goal can be reached; a vague one can’t." },
  { title: "Write it down", how: "A goal that isn’t written down is only a wish. Write it as if it is already true: “I …”, present tense, positive, personal." },
  { title: "Set a deadline", how: "Every goal here has one: the end of its day, week or month." },
  { title: "List everything you’ll need to do", how: "Add the steps under the goal as they come to you." },
  { title: "Turn the list into a plan", how: "Put the steps in order, and know which one matters most." },
  { title: "Act on it right away", how: "Do one thing toward it now, while the decision is fresh." },
  { title: "Do something every day", how: "Something, every day, toward your biggest goal. The streak counts the days." },
];

/** Jim Rohn's rules for running the day, the week and the month. */
export const ROHN_RULES: { title: string; how: string }[] = [
  { title: "Finish it on paper first", how: "Don’t start the day until it’s planned — or the week, or the month. Plan tomorrow tonight." },
  { title: "Reasons come first", how: "Write why each goal matters. A strong why carries you through when it gets hard." },
  { title: "Discipline, a little every day", how: "Small, simple disciplines done daily beat big bursts now and then." },
  { title: "Review and carry forward", how: "At the end of each period, look back. Carry forward what still matters; let go of the rest." },
];

/** Brian Tracy, Eat That Frog: the most important task, done first. */
export const FROG = {
  title: "Eat that frog",
  how: "Mark the one goal that matters most today. Do it first, before anything else.",
};
