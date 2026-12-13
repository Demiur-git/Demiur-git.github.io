export type ReadingNote =
	| { kind: "creative" }
	| { kind: "curator"; text: string };

export interface LibraryConfig {
	/** 文章标识（不含 .md 扩展名），最多三篇，按填写顺序展示。 */
	recommendedPostIds: string[];
	/** 按文章标识选用原摘要作为创作手记，或单独填写馆主荐语。 */
	readingNotes?: Record<string, ReadingNote>;
}
