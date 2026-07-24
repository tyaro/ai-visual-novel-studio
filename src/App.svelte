<script lang="ts">
  import { onMount } from "svelte";
  import GameRuntime from "./lib/components/GameRuntime.svelte";
  import StudioApp from "./StudioApp.svelte";
  import { getLaunchContext } from "./lib/runtime/gateway";
  import type { LaunchContext } from "./lib/runtime/types";

  let context: LaunchContext | null = null;
  let startupError = "";

  onMount(async () => {
    try {
      context = await getLaunchContext();
    } catch (error) {
      startupError =
        typeof error === "object" && error !== null && "message" in error
          ? String(error.message)
          : String(error);
    }
  });
</script>

{#if startupError}
  <main class="startup-error">
    <div>
      <span>!</span>
      <h1>作品を起動できません</h1>
      <p>{startupError}</p>
    </div>
  </main>
{:else if !context}
  <main class="startup-loading" aria-label="起動中">
    <div class="startup-mark">✦</div>
    <span>AI VISUAL NOVEL STUDIO</span>
  </main>
{:else if context.mode === "game" && context.project}
  <GameRuntime project={context.project} />
{:else}
  <StudioApp />
{/if}

<style>
  .startup-loading,
  .startup-error {
    min-height: 100vh;
    display: grid;
    place-items: center;
    color: #eae7f7;
    background:
      radial-gradient(circle at 50% 40%, rgba(126, 105, 226, 0.2), transparent 28rem),
      #0d0e14;
  }
  .startup-loading {
    align-content: center;
    gap: 14px;
    color: #88849f;
    font-size: 9px;
    letter-spacing: 0.22em;
  }
  .startup-mark {
    width: 54px;
    height: 54px;
    display: grid;
    place-items: center;
    border-radius: 17px;
    color: #ddd6ff;
    background: linear-gradient(145deg, #8e7cf0, #5545b7);
    box-shadow: 0 16px 45px rgba(93, 72, 209, 0.32);
    animation: pulse 1.5s ease-in-out infinite;
  }
  .startup-error div {
    max-width: 520px;
    padding: 35px;
    text-align: center;
  }
  .startup-error span {
    width: 48px;
    height: 48px;
    display: grid;
    place-items: center;
    margin: 0 auto 16px;
    border-radius: 50%;
    color: #f1b7b7;
    background: rgba(203, 86, 86, 0.16);
  }
  .startup-error h1 {
    margin: 0;
    font-size: 21px;
  }
  .startup-error p {
    color: #9995a8;
    font-size: 12px;
    line-height: 1.8;
  }
  @keyframes pulse {
    50% { transform: scale(1.05); box-shadow: 0 18px 54px rgba(93, 72, 209, 0.42); }
  }
</style>
