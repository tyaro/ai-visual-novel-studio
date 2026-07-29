<script lang="ts">
  import {
    STUDIO_EDITOR_MODES,
    type StudioEditorMode,
  } from "../studio/editor-mode";

  export let mode: StudioEditorMode;
  export let onmodechange: (mode: StudioEditorMode) => void;
</script>

<nav class="studio-mode-tabs" aria-label="制作モード">
  {#each STUDIO_EDITOR_MODES as option (option.id)}
    <button
      class:active={mode === option.id}
      type="button"
      aria-pressed={mode === option.id}
      onclick={() => onmodechange(option.id)}
    ><span>{option.icon}</span>{option.label}</button>
  {/each}
</nav>
