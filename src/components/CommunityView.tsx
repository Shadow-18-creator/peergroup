import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bookmark,
  Flag,
  Heart,
  Loader2,
  MessageSquare,
  Paperclip,
  PlusCircle,
  Send,
} from 'lucide-react';
import { uploadMediaFile } from '../services/apiClient';
import type { PeerUserProfile } from '../utils/phase2';
import {
  COMMUNITY_CATEGORIES,
  type CommunityCategory,
  type CommunityPost,
} from '../utils/phase3';
import { PeerAvatar } from './PeerAvatar';

type CommunityPostWithAttachment = CommunityPost & { attachmentUrl?: string };

interface CommunityViewProps {
  user: PeerUserProfile;
  posts: readonly CommunityPostWithAttachment[];
  followedTopics: readonly CommunityCategory[];
  blockedPeerIds: readonly string[];
  mutedPeerIds: readonly string[];
  onToggleFollowTopic: (category: CommunityCategory) => void;
  onCreatePost: (post: CommunityPostWithAttachment) => void;
  onToggleLike: (postId: string) => void;
  onAddComment: (postId: string, body: string) => void;
  onAddReply: (postId: string, commentId: string, body: string) => void;
  onSelectPeer: (peerId: string) => void;
  onReportPost: (post: CommunityPost) => void;
}

export function CommunityView({
  user,
  posts,
  followedTopics,
  blockedPeerIds,
  mutedPeerIds,
  onToggleFollowTopic,
  onCreatePost,
  onToggleLike,
  onAddComment,
  onAddReply,
  onSelectPeer,
  onReportPost,
}: CommunityViewProps) {
  const [activeCategory, setActiveCategory] = useState<'All' | CommunityCategory>(
    'All'
  );
  const [composerOpen, setComposerOpen] = useState(false);
  const [postKind, setPostKind] = useState<'Post' | 'Question' | 'Resource'>('Post');
  const [postCategory, setPostCategory] =
    useState<CommunityCategory>('Programming');
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [resourceLabel, setResourceLabel] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState<string | undefined>(undefined);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [replyOpenKey, setReplyOpenKey] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');

  const visiblePosts = posts.filter((post) => {
    if (post.removedByMod) return false;
    if (
      blockedPeerIds.includes(post.authorPeerId) ||
      mutedPeerIds.includes(post.authorPeerId)
    ) {
      return false;
    }
    if (activeCategory !== 'All' && post.category !== activeCategory) {
      return false;
    }
    return true;
  });

  const handleAttachmentUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setComposerError(null);
    setUploadingAttachment(true);
    try {
      const res = await uploadMediaFile(file, 'attachment');
      setAttachmentUrl(res.url);
      setAttachmentName(res.name);
      if (!resourceLabel.trim()) {
        setResourceLabel(res.name);
      }
    } catch (err) {
      setComposerError(
        err instanceof Error ? err.message : 'File upload failed.'
      );
    } finally {
      setUploadingAttachment(false);
      e.target.value = '';
    }
  };

  const handleCreatePost = (e: FormEvent) => {
    e.preventDefault();
    if (postTitle.trim().length < 5 || postBody.trim().length < 15) {
      setComposerError('Add a title (5+ characters) and body (15+ characters).');
      return;
    }
    const created: CommunityPostWithAttachment = {
      id: `post-${Date.now()}`,
      authorPeerId: user.id,
      authorName: user.name,
      authorPhotoUrl: user.photoUrl,
      category: postCategory,
      kind: postKind,
      title: postTitle.trim(),
      body: postBody.trim(),
      resourceLabel:
        resourceLabel.trim() ? resourceLabel.trim() : undefined,
      attachmentUrl,
      createdAt: 'Just now',
      likesCount: 1,
      likedByMe: true,
      comments: [],
    };
    onCreatePost(created);
    setPostTitle('');
    setPostBody('');
    setResourceLabel('');
    setAttachmentUrl(undefined);
    setAttachmentName(null);
    setComposerError(null);
    setComposerOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
            Open peer knowledge exchange
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Community discussions
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Ask questions, share resources, follow topics, and collaborate across peer circles.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setComposerOpen((v) => !v)}
          className="inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          <span>{composerOpen ? 'Close composer' : 'New discussion'}</span>
        </button>
      </div>

      {/* Category Filter Bar + Topic Follow */}
      <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveCategory('All')}
            className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
              activeCategory === 'All'
                ? 'bg-[#00D9FF] text-[#030712]'
                : 'border border-white/10 text-[#CBD5E1] hover:border-white/25'
            }`}
          >
            All topics
          </button>
          {COMMUNITY_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
                activeCategory === cat
                  ? 'bg-[#00D9FF] text-[#030712]'
                  : 'border border-white/10 text-[#CBD5E1] hover:border-white/25'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {activeCategory !== 'All' && (
          <div className="flex items-center justify-between border-t border-white/8 pt-3 text-xs">
            <span className="text-[#94A3B8]">
              Topic: <strong className="text-white">{activeCategory}</strong>
            </span>
            <button
              type="button"
              onClick={() => onToggleFollowTopic(activeCategory)}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold cursor-pointer ${
                followedTopics.includes(activeCategory)
                  ? 'border-[#00D9FF]/50 bg-[#00D9FF]/15 text-[#00D9FF]'
                  : 'border-white/15 text-[#E2E8F0] hover:border-white/30'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {followedTopics.includes(activeCategory)
                  ? 'Following topic'
                  : 'Follow topic'}
              </span>
            </button>
          </div>
        )}
      </section>

      {/* Post Composer */}
      {composerOpen && (
        <form
          onSubmit={handleCreatePost}
          className="rounded-2xl border border-[#00D9FF]/35 bg-[#071022]/90 p-6 space-y-4"
        >
          <h2 className="font-display text-base font-semibold text-white">
            Start a discussion, question, or resource thread
          </h2>
          {composerError && (
            <p role="alert" className="text-xs text-[#FDA4AF]">
              {composerError}
            </p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <span className="block text-xs text-[#CBD5E1]">Type</span>
              <div className="mt-1 grid grid-cols-3 gap-1.5">
                {(['Post', 'Question', 'Resource'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPostKind(k)}
                    className={`min-h-[38px] rounded-lg border text-xs font-semibold cursor-pointer ${
                      postKind === k
                        ? 'border-[#00D9FF] bg-[#00D9FF]/16 text-white'
                        : 'border-white/12 text-[#94A3B8]'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="comm-cat" className="block text-xs text-[#CBD5E1]">
                Category
              </label>
              <select
                id="comm-cat"
                value={postCategory}
                onChange={(e) =>
                  setPostCategory(e.target.value as CommunityCategory)
                }
                className="mt-1 block min-h-[38px] w-full rounded-lg border border-white/15 bg-[#030712] px-3 text-xs text-white"
              >
                {COMMUNITY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="comm-title" className="block text-xs text-[#CBD5E1]">
              Title
            </label>
            <input
              id="comm-title"
              type="text"
              value={postTitle}
              onChange={(e) => setPostTitle(e.target.value)}
              placeholder="What would you like to ask or share with peers?"
              className="mt-1 block min-h-[42px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="comm-body" className="block text-xs text-[#CBD5E1]">
              Details
            </label>
            <textarea
              id="comm-body"
              rows={3}
              value={postBody}
              onChange={(e) => setPostBody(e.target.value)}
              placeholder="Share context, takeaways, or what you've tried so far…"
              className="mt-1 block w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
            />
          </div>

          {postKind === 'Resource' && (
            <div>
              <label htmlFor="comm-res" className="block text-xs text-[#CBD5E1]">
                Resource title or reference
              </label>
              <input
                id="comm-res"
                type="text"
                value={resourceLabel}
                onChange={(e) => setResourceLabel(e.target.value)}
                placeholder="e.g. Interactive SQL Indexing Guide"
                className="mt-1 block min-h-[40px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-xs text-white"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-xs font-medium text-[#CBD5E1] hover:border-[#00D9FF]/50 hover:text-white">
              {uploadingAttachment ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00D9FF]" />
              ) : (
                <Paperclip className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
              )}
              <span>
                {attachmentName ? `Attached: ${attachmentName}` : 'Attach PDF, note, or image'}
              </span>
              <input
                type="file"
                accept="image/*,.pdf,.txt,.md"
                onChange={handleAttachmentUpload}
                disabled={uploadingAttachment}
                className="sr-only"
              />
            </label>

            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-[#00D9FF] px-6 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
            >
              Publish to community
            </button>
          </div>
        </form>
      )}

      {/* Discussions Feed */}
      {visiblePosts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#071022]/60 p-10 text-center">
          <p className="font-display text-base font-semibold text-white">
            No threads in {activeCategory} yet.
          </p>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Start the first conversation or share a helpful resource.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {visiblePosts.map((post) => (
            <article
              key={post.id}
              className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6"
            >
              {/* Meta Header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <PeerAvatar
                    src={post.authorPhotoUrl}
                    name={post.authorName}
                    size="sm"
                  />
                  <div className="text-xs">
                    <button
                      type="button"
                      onClick={() => onSelectPeer(post.authorPeerId)}
                      className="font-semibold text-white hover:text-[#00D9FF] cursor-pointer"
                    >
                      {post.authorName}
                    </button>
                    <p className="text-[#94A3B8]">
                      {post.category} · {post.kind} · {post.createdAt}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onReportPost(post)}
                  aria-label={`Report post ${post.title}`}
                  className="inline-flex items-center gap-1 text-xs text-[#64748B] hover:text-rose-300 cursor-pointer"
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Report</span>
                </button>
              </div>

              <h2 className="mt-4 font-display text-lg font-bold text-white">
                {post.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#CBD5E1]">
                {post.body}
              </p>

              {(post.resourceLabel || post.attachmentUrl) && (
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs font-medium text-[#7DD3FC]">
                  {post.resourceLabel && (
                    <span>Shared resource: {post.resourceLabel}</span>
                  )}
                  {post.attachmentUrl && (
                    <a
                      href={post.attachmentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#00D9FF]/35 bg-[#00D9FF]/10 px-2.5 py-1 text-[11px] text-[#7DD3FC] hover:text-white"
                    >
                      <Paperclip className="h-3 w-3" aria-hidden="true" />
                      <span>Open attachment</span>
                    </a>
                  )}
                </div>
              )}

              {/* Actions Row */}
              <div className="mt-4 flex items-center gap-5 border-t border-white/8 pt-3.5 text-xs">
                <button
                  type="button"
                  onClick={() => onToggleLike(post.id)}
                  aria-pressed={post.likedByMe}
                  className={`inline-flex items-center gap-1.5 font-semibold cursor-pointer ${
                    post.likedByMe
                      ? 'text-[#00D9FF]'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  <Heart
                    className={`h-4 w-4 ${post.likedByMe ? 'fill-current' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="font-mono-num">{post.likesCount}</span>
                </button>

                <span className="inline-flex items-center gap-1.5 text-[#94A3B8]">
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                  <span className="font-mono-num">
                    {post.comments.length}{' '}
                    {post.comments.length === 1 ? 'comment' : 'comments'}
                  </span>
                </span>
              </div>

              {/* Comments & Replies */}
              <div className="mt-4 space-y-3 border-t border-white/8 pt-4">
                {post.comments.map((comment) => {
                  const rKey = `${post.id}:${comment.id}`;
                  return (
                    <div
                      key={comment.id}
                      className="rounded-xl border border-white/8 bg-[#030712]/65 p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">
                          {comment.authorName}
                        </span>
                        <span className="text-[#64748B]">{comment.createdAt}</span>
                      </div>
                      <p className="mt-1 text-[#CBD5E1]">{comment.body}</p>

                      {comment.replies.length > 0 && (
                        <div className="mt-2.5 space-y-2 border-t border-white/8 pt-2.5 pl-3">
                          {comment.replies.map((rep) => (
                            <div key={rep.id}>
                              <span className="font-semibold text-[#7DD3FC]">
                                {rep.authorName}
                              </span>{' '}
                              <span className="text-[#64748B]">· {rep.createdAt}</span>
                              <p className="mt-0.5 text-[#CBD5E1]">{rep.body}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      {replyOpenKey === rKey ? (
                        <div className="mt-2.5 flex gap-2">
                          <input
                            type="text"
                            value={replyDraft}
                            onChange={(e) => setReplyDraft(e.target.value)}
                            placeholder={`Reply to ${comment.authorName}…`}
                            className="min-h-[34px] flex-1 rounded-lg border border-white/15 bg-white/[0.04] px-3 text-xs text-white focus:border-[#00D9FF] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!replyDraft.trim()) return;
                              onAddReply(post.id, comment.id, replyDraft.trim());
                              setReplyDraft('');
                              setReplyOpenKey(null);
                            }}
                            className="min-h-[34px] rounded-lg bg-[#00D9FF] px-3 text-xs font-semibold text-[#030712] cursor-pointer"
                          >
                            Reply
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setReplyOpenKey(rKey);
                            setReplyDraft('');
                          }}
                          className="mt-2 text-[11px] font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
                        >
                          Reply
                        </button>
                      )}
                    </div>
                  );
                })}

                {/* Add Comment */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const text = (commentDrafts[post.id] ?? '').trim();
                    if (!text) return;
                    onAddComment(post.id, text);
                    setCommentDrafts((p) => ({ ...p, [post.id]: '' }));
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={commentDrafts[post.id] ?? ''}
                    onChange={(e) =>
                      setCommentDrafts((p) => ({
                        ...p,
                        [post.id]: e.target.value,
                      }))
                    }
                    aria-label={`Add a comment on ${post.title}`}
                    placeholder="Add a helpful comment…"
                    className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label={`Submit comment on ${post.title}`}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#00D9FF]/40 bg-[#00D9FF]/12 px-3.5 text-xs font-semibold text-white hover:bg-[#00D9FF] hover:text-[#030712] cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Comment</span>
                  </button>
                </form>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
