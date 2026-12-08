/** Word mark "IndustryFour": set as text, "Four" in accent text color (docs/design.md). */
export function Wordmark() {
  return (
    // The product name is a brand, not a translatable text.
    <span className="wordmark">
      <span>Industry</span>
      <span className="wordmark-four">Four</span>
    </span>
  );
}
