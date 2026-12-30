<script lang="ts">
  // Round close button for the top corner of a dialog. The cross is Lucide's x (ISC
  // licence, credited in Credits): drawn, so it sits in the middle, which a × in the
  // font does not.
  import X from '@lucide/svelte/icons/x';
  let { onclick }: { onclick: () => void } = $props();
</script>

<button aria-label="Close" {onclick}>
  <X />
</button>

<style>
  button {
    display: grid;
    place-items: center;
    width: 2.5rem;
    height: 2.5rem;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: var(--surface-2);
    color: var(--text-secondary);
  }
  button :global(.lucide-icon) {
    width: 1.25rem;
    height: 1.25rem;
  }
</style>
