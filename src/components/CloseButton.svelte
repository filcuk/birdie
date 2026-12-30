<script lang="ts">
  // Round close button for the top corner of a dialog. The cross is Lucide's x (ISC
  // licence, credited in Credits): drawn, so it sits in the middle, which a × in the
  // font does not.
  let { onclick }: { onclick: () => void } = $props();
</script>

<button aria-label="Close" {onclick}>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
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
  svg {
    width: 1.25rem;
    height: 1.25rem;
  }
</style>
