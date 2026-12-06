/** Product mark + name. Rendered as a button when it navigates home. */
export function Brand({ onClick }: { onClick?: () => void }) {
  const content = (
    <>
      <span className="brand-mark" aria-hidden="true">
        M
      </span>
      <span className="brand-name">Monster Math</span>
    </>
  );
  return onClick ? (
    <button type="button" className="brand" onClick={onClick} aria-label="Monster Math — về trang chủ">
      {content}
    </button>
  ) : (
    <span className="brand">{content}</span>
  );
}
