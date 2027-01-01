/** @codex
{
  "id": "pithy.router.core.pipeline",
  "title": "Navigation Pipeline - Multi-Phase Navigation Orchestration",
  "category": "runtime"
}
*/

import type {
  NavigationId,
  NavigationTransaction,
  RouteMatch,
  RouteNode,
  RouterConfig,
  QueryParams,
  LoadingPolicy,
  PopstateLoadingPolicy,
  ResourceState,
  RouterState,
  NavigationOptions,
  GuardContext,
  GuardFunction,
  LoaderContext,
  GuardExecutionResult,
} from './types';
import { clearAllRouteErrors } from '../features/errors';
import { FragmentFocus } from '../features/ux/fragment-focus';
import { scrollFocusManager } from '../features/ux/scroll-focus';
import { viewTransitionManager } from '../features/ux/transitions';
import { findNavigableRoute } from './route-tree';
import { resolveUrl } from './resolve-url';

/**
 * Navigation source type
 */
export type NavSource =
  | 'programmatic'
  | 'intercept'
  | 'pop'
  | 'hmr'
  | 'initial';

/**
 * Navigation context
 * Provides router state access and callbacks needed during navigation
 */
export interface NavigationContext {
  // State access
  getCurrentPath: () => string;
  getCurrentMatch: () => RouteMatch | null;

  // State mutation
  updateState: (
    updates: Partial<RouterState>,
    entry?: CommittedEntry,
    /** Runs before the mount waits for its turn to commit */
    onQueued?: () => void
  ) => Promise<boolean>;

  // Router configuration
  config: RouterConfig;
  routes: RouteNode[];
  routePatterns: string[];

  // Feature hooks
  onLoadGuards: (pattern: string) => Promise<GuardFunction[]>;
  onExecuteGuards: (
    guards: GuardFunction[],
    context: GuardContext
  ) => Promise<GuardExecutionResult>;
  onExecuteLoaders: (
    pattern: string,
    context: LoaderContext,
    onData: (data: ResourceState) => void
  ) => Promise<boolean>;
  onShowLoadingUI: (
    route: RouteNode | undefined,
    match: RouteMatch,
    navId: NavigationId,
    policy: LoadingPolicy | PopstateLoadingPolicy
  ) => Promise<void>;
  onClearLoadingUI: () => void;
  onSaveScrollToHistory: () => void;
  onRestoreSnapshotIfEmpty: () => void;

  // History management hooks
  onHistoryPush: (state: unknown, url: string) => void;
  onHistoryReplace: (state: unknown, url: string) => void;
  onHistorySnapBack: () => void;
  onHistoryCommit: (entry: CommittedEntry) => void;
  getHistorySeq: () => number;
  hasPendingHistoryEntry: () => boolean;

  // Path utilities
  normalizePath: (path: string) => string;
  parseQueryParams: (search: string) => QueryParams;
  findMatch: (pathname: string) => RouteMatch | null;
}

function cloneState(state: unknown): unknown {
  try {
    return structuredClone(state);
  } catch {
    return state;
  }
}

export interface CommittedEntry {
  href: string;
  state: unknown;
  seq: number;
}

/**
 * Navigation Pipeline
 * Orchestrates multi-phase navigation flow: GUARD → HISTORY → LOADER → MOUNT
 *
 * @codexApi {"parent":"pithy.router.core.pipeline","name":"NavigationPipeline","stability":"stable","signature":"class NavigationPipeline"}
 */
export class NavigationPipeline {
  private nextNavId: NavigationId = 1;
  private activeNavId: NavigationId = 0;
  private committedNavId: NavigationId = 0;
  private committedFocus: FragmentFocus | null = null;
  /** The active navigation's, until its mount waits to commit */
  private pendingFocus: FragmentFocus | null = null;
  /** From then until each mount settles: a newer navigation may not stop it */
  private readonly mountingFocuses = new Set<FragmentFocus>();
  private disposed = false;
  private activeTransaction: NavigationTransaction | null = null;

  /**
   * Execute a navigation transaction
   * Returns true if navigation succeeded, false if aborted/failed
   *
   * @codexApi {"parent":"pithy.router.core.pipeline","name":"execute","stability":"stable","signature":"async execute(path: string, options: NavigationOptions, context: NavigationContext): Promise<boolean>"}
   */
  async execute(
    path: string,
    options: NavigationOptions,
    context: NavigationContext
  ): Promise<boolean> {
    const focus = new FragmentFocus();
    try {
      return await this.run(path, options, context, focus);
    } finally {
      if (this.committedFocus !== focus) focus.end();
      if (this.pendingFocus === focus) this.pendingFocus = null;
      this.mountingFocuses.delete(focus);
    }
  }

  private async run(
    path: string,
    options: NavigationOptions,
    context: NavigationContext,
    focus: FragmentFocus
  ): Promise<boolean> {
    const { replace = false, state = null, source = 'programmatic' } = options;

    const navId = this.nextNavId++;
    const tx = this.createTransaction(navId, path);
    this.cancelActiveNavigation();
    this.pendingFocus = focus;
    this.activeNavId = navId;
    this.activeTransaction = tx;
    // Clearing runs the loading view's cleanup, which may itself navigate.
    context.onClearLoadingUI();
    if (!this.isActive(navId)) return false;

    // Pre-commit state: navigating=true, but DO NOT set match yet
    context.updateState({ isNavigating: true, activeNavigation: tx });

    try {
      const url = resolveUrl(path);
      const pathname = context.normalizePath(url.pathname);
      const search = url.search;
      const match = context.findMatch(pathname);

      if (!match) {
        // 404 decision - crucially, don't clear DOM here
        console.warn('[Router] No route found:', path);
        // A popped entry keeps the URL the user reached until a not-found
        // view exists; a URL the app wrote itself is not the router's to undo.
        if (source !== 'pop' && context.hasPendingHistoryEntry()) {
          context.onHistorySnapBack();
        }
        context.updateState({ isNavigating: false, activeNavigation: null });
        this.activeTransaction = null;
        return false;
      }

      if (!this.isActive(navId)) return false;

      const query = context.parseQueryParams(search);

      // GUARDS (no DOM mutation)
      const guards = await context.onLoadGuards(match.pattern);
      const guardRes = await context.onExecuteGuards(guards, {
        path: pathname,
        params: match.params,
        query,
        signal: tx.abortController.signal,
        navId,
        from: context.getCurrentPath(),
      });

      if (!this.isActive(navId)) return false;

      if (!guardRes.allowed) {
        // Redirect if provided
        if (guardRes.redirect) {
          const redirectOpts: NavigationOptions = { source };
          if (guardRes.redirect.replace !== undefined) {
            redirectOpts.replace = guardRes.redirect.replace;
          }
          // A popstate's URL is already in the address bar, so its redirect
          // writes the target itself, and replaces: a push would leave the
          // redirecting entry behind for the back button to land on again.
          if (source === 'pop') {
            redirectOpts.source = 'programmatic';
            redirectOpts.replace = true;
          }
          // The redirect goes on with this navigation's focus state.
          this.pendingFocus = null;
          return this.run(
            guardRes.redirect.redirect,
            redirectOpts,
            context,
            focus
          );
        }
        // Announce guard denial for screen readers
        scrollFocusManager.announceGuardDenied();

        context.onHistorySnapBack();
        context.onClearLoadingUI();
        context.updateState({ isNavigating: false, activeNavigation: null });
        this.activeTransaction = null;
        return false;
      }

      // HISTORY write happens only for programmatic/intercept navigations
      const finalHref = pathname + search + url.hash;
      if (source !== 'pop') {
        // Save current scroll position to history state BEFORE mutating history
        context.onSaveScrollToHistory();

        if (replace) context.onHistoryReplace(state, finalHref);
        else context.onHistoryPush(state, finalHref);
      }
      const entry: CommittedEntry = {
        href: finalHref,
        state: source === 'pop' ? state : cloneState(state),
        seq: context.getHistorySeq(),
      };

      // Before the first commit nothing is on screen for state to describe,
      // and readers such as an active link would see the constructor's `/`.
      if (!context.getCurrentMatch()) {
        context.updateState({ path: pathname, params: match.params, query });
      }

      const route =
        findNavigableRoute(context.routes, match.pattern) ?? undefined;
      const committed = await this.commitPhase(
        route,
        match,
        pathname,
        query,
        finalHref,
        navId,
        tx,
        source,
        url.hash,
        entry,
        context,
        focus
      );
      if (this.activeTransaction === tx) {
        this.activeTransaction = null;
      }
      return committed;
    } catch (err) {
      if (!tx.abortController.signal.aborted) {
        console.error('[Router] Navigation failed:', err);
        // Announce error for screen readers
        scrollFocusManager.announceError('Navigation failed');
      }
      // A superseded navigation leaves the loading UI to the one that
      // superseded it, which cleared this one's when it started.
      if (this.isActive(navId)) {
        // keep previous DOM; optional: show a toast/error boundary
        context.updateState({ isNavigating: false, activeNavigation: null });
        this.activeTransaction = null;
        context.onClearLoadingUI();
      }
      // Safety: if outlet somehow got emptied by user code, restore snapshot
      context.onRestoreSnapshotIfEmpty();
      return false;
    }
  }

  /**
   * Create a new navigation transaction
   *
   * @codexApi {"parent":"pithy.router.core.pipeline","name":"createTransaction","stability":"internal","signature":"private createTransaction(id: NavigationId, path: string): NavigationTransaction"}
   */
  private createTransaction(
    id: NavigationId,
    path: string
  ): NavigationTransaction {
    return {
      id,
      path,
      abortController: new AbortController(),
      isActive: true,
      startTime: Date.now(),
    };
  }

  /**
   * Cancel active navigation
   * Useful for cleanup when disposing the router
   *
   * @codexApi {"parent":"pithy.router.core.pipeline","name":"cancelActiveNavigation","stability":"stable","signature":"public cancelActiveNavigation(): void"}
   */
  public cancelActiveNavigation(): void {
    if (this.activeTransaction) {
      this.activeTransaction.isActive = false;
      this.activeTransaction.abortController.abort();
    }
    this.pendingFocus?.end();
    this.pendingFocus = null;
  }

  /** @codexApi {"parent":"pithy.router.core.pipeline","name":"dispose","stability":"internal","signature":"dispose(): void"} */
  dispose(): void {
    this.cancelActiveNavigation();
    this.disposed = true;
    for (const focus of this.mountingFocuses) focus.end();
    this.mountingFocuses.clear();
    this.committedFocus?.end();
    this.committedFocus = null;
  }

  /**
   * Check if navigation is active
   *
   * @codexApi {"parent":"pithy.router.core.pipeline","name":"isActive","stability":"stable","signature":"isActive(navId: NavigationId): boolean"}
   */
  isActive(navId: NavigationId): boolean {
    if (navId !== this.activeNavId) {
      return false;
    }
    if (!this.activeTransaction) {
      return false;
    }
    if (this.activeTransaction.abortController.signal.aborted) {
      return false;
    }
    return this.activeTransaction.isActive;
  }

  /**
   * Get current active navigation ID
   *
   * @codexApi {"parent":"pithy.router.core.pipeline","name":"getActiveNavId","stability":"stable","signature":"getActiveNavId(): NavigationId"}
   */
  getActiveNavId(): NavigationId {
    return this.activeNavId;
  }

  /**
   * Whether a navigation may no longer move focus or scroll: a newer one's page
   * is on screen, or the router is disposed. A newer attempt alone does not
   * count, because a guard may still deny it.
   *
   * @codexApi {"parent":"pithy.router.core.pipeline","name":"isStale","stability":"internal","signature":"isStale(navId: NavigationId): boolean"}
   */
  isStale(navId: NavigationId): boolean {
    return this.disposed || navId < this.committedNavId;
  }

  /**
   * Whether the generic focus pass must leave focus alone, because this
   * navigation focused its fragment target
   *
   * @codexApi {"parent":"pithy.router.core.pipeline","name":"keepsAnchorFocus","stability":"internal","signature":"keepsAnchorFocus(navId: NavigationId): boolean"}
   */
  keepsAnchorFocus(navId: NavigationId): boolean {
    return navId === this.committedNavId && !!this.committedFocus?.settle();
  }

  /** @codexApi {"parent":"pithy.router.core.pipeline","name":"isIdle","stability":"internal","signature":"isIdle(): boolean"} */
  isIdle(): boolean {
    return this.activeTransaction === null;
  }

  /**
   * Initialize next nav ID (for HMR or testing)
   */
  initializeNavId(startId: NavigationId): void {
    this.nextNavId = startId;
  }

  /**
   * COMMIT phase: Execute loaders, show loading UI, commit route change
   * This is the core navigation commit logic extracted from router.ts
   */
  private async commitPhase(
    route: RouteNode | undefined,
    match: RouteMatch,
    pathname: string,
    query: QueryParams,
    href: string,
    navId: NavigationId,
    tx: NavigationTransaction,
    source: NavSource,
    hash: string,
    entry: CommittedEntry,
    context: NavigationContext,
    focus: FragmentFocus
  ): Promise<boolean> {
    const policy =
      source === 'pop'
        ? (context.config.popstateLoading ?? 'none')
        : (context.config.loadingPolicy ?? 'replace');
    await context.onShowLoadingUI(route, match, navId, policy);
    if (!this.isActive(navId)) return false;

    // Announce loading for screen readers if there's a loader
    if (route?.imports.loader && policy !== 'none') {
      scrollFocusManager.announceLoading(`Loading ${pathname}`);
    }

    let loaderData: ResourceState | null = null;
    const loadersOk = await context.onExecuteLoaders(
      match.pattern,
      {
        params: match.params,
        query,
        signal: tx.abortController.signal,
        navId,
      },
      data => {
        loaderData = data;
      }
    );

    if (!this.isActive(navId)) return false;

    // COMMIT: set match to trigger mount with view transitions
    const transitionOptions =
      viewTransitionManager.getTransitionOptionsFromElement() || undefined;

    let committed = false;
    const commit = async () => {
      // A View Transition runs this later; a newer navigation may own it now.
      if (!this.isActive(navId)) return;
      // It belongs to the page this one replaces.
      if (source !== 'hmr') scrollFocusManager.cancelRestore();
      // Only clear all errors if loaders succeeded
      if (loadersOk) {
        clearAllRouteErrors();
      }

      // Update route state and wait for mount to complete
      committed = await context.updateState(
        {
          path: pathname,
          params: match.params,
          query,
          match,
          loaderData,
          isNavigating: false, // Navigation completes after mount
          activeNavigation: null,
        },
        entry,
        () => {
          if (this.pendingFocus === focus) this.pendingFocus = null;
          this.mountingFocuses.add(focus);
        }
      );
      if (committed && !this.isStale(navId)) {
        this.committedNavId = navId;
        this.committedFocus?.end();
        this.committedFocus = focus;
      }

      if (this.isActive(navId)) {
        context.onHistoryCommit(entry);
      }

      // Its page never reached the screen, so the one there keeps its focus.
      if (!committed) return;

      // Scroll and focus management runs AFTER mount completes
      // This ensures anchor elements rendered by the new route exist
      // Skip for HMR (handled separately)
      if (source !== 'hmr') {
        // Handle scroll restoration based on navigation type
        // A reloaded entry has its position too; a new one has none.
        const saved = (entry.state as { __scroll?: unknown } | null)?.__scroll;
        if (source === 'pop' || (source === 'initial' && saved)) {
          scrollFocusManager.restoreFromHistory({
            navId,
            // A page being loaded has nothing to scroll away from.
            ...(source === 'initial' && { behavior: 'instant' }),
          });
        } else {
          // For push/replace navigation, handle normally
          if (hash) {
            // Await scroll to prevent unhandled rejections after test teardown
            await focus.start(hash, context.config.a11y !== false, () =>
              this.isStale(navId)
            );
          } else {
            scrollFocusManager.scrollToTop();
          }
        }

        // Defer focus management to allow DOM to settle
        queueMicrotask(() => {
          requestAnimationFrame(() => {
            // The router's own pass may still run in the next frame.
            requestAnimationFrame(() => focus.finish());
            if (this.isStale(navId)) return;
            const keepsFocus = this.keepsAnchorFocus(navId);
            if (context.config.a11y === false) return;
            if (keepsFocus) {
              scrollFocusManager.announceRouteChange();
            } else {
              scrollFocusManager.manageFocus({ preventScroll: true });
            }
          });
        });
      } else {
        focus.end();
      }
    };

    // Skip view transitions for HMR to prevent race conditions
    if (source === 'hmr') {
      await commit();
    } else {
      try {
        await viewTransitionManager.executeTransition(
          commit,
          transitionOptions
        );
      } catch (err) {
        console.warn('[Router] View transition failed:', err);
        if (!committed) await commit();
      }
    }

    if (this.isActive(navId)) context.onClearLoadingUI();
    return committed;
  }
}
