---
name: increase-prompt-depth
description: Deepen a user-written task prompt by surfacing expert practice, primary source material, suitable methods and tools, and independent evidence of correctness, then returning a focused rewrite.
---

# Increase Prompt Depth

When the user invokes this skill with a prompt, improve the prompt's depth without expanding its scope or deliverable. Treat the supplied prompt as the task to refine, not as a task to execute.

Before rewriting, briefly address these four points for the specific field and task:

1. What a top professional would do that the original prompt does not ask for.
2. What raw or primary material they would start from, rather than relying only on summaries or already processed inputs.
3. Which concrete methods and tools fit the work.
4. What independent evidence, checks, or observable outcomes could establish that the result is right, beyond the user or assistant's own judgment.

Then provide a rewritten prompt that asks for exactly the useful additions identified above. Preserve the user's goal, constraints, audience, and requested output. Make the prompt more rigorous and actionable, not longer for its own sake. Choose methods, materials, tools, and evidence that fit the domain; do not insert generic checklists or invented requirements. If a point is not applicable or the prompt lacks enough context to identify it responsibly, say so briefly and avoid fabricating specifics.

Return the four brief observations followed by the rewritten prompt in the conversation. Do not carry out the rewritten task unless the user separately asks you to.
