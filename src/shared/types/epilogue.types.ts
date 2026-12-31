/** What an investigator can do between two chapters. `let_go` is the Keeper deciding that the insanity is over. */
export const PRACTICES = ['reward', 'mastery', 'private_care', 'institution', 'psychotherapy', 'self_help', 'let_go'] as const
export type Practice = (typeof PRACTICES)[number]

export const CHAPTER_NAME_MAX_LENGTH = 120
