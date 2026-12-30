/**
 * One tap on this element, as a function that can be called twice in the same instant (fireEvent is
 * async and must be awaited one at a time, so it cannot make two taps before a re-render).
 * A React Native Pressable puts its press logic on the host View's `onClick`.
 */
export const tapOf = (el: { props: Record<string, unknown> }): (() => void) => {
  const onClick = el.props.onClick;
  if (typeof onClick !== 'function') throw new Error('this element has no onClick');
  return () =>
    (onClick as (e: unknown) => void)({ nativeEvent: {}, stopPropagation() {}, persist() {} });
};
