// Reusable card surface (MULU Fresh): solid white, hairline border, soft shadow.
// The name is historical — cards are no longer translucent (no backdrop-blur:
// Android WebView rendered it unreliably, see CLAUDE.md "Glass surfaces").
// Works in both LTR and RTL contexts — no directional styles.
// Accepts `as` for polymorphic rendering: <GlassCard as={Link} to="/somewhere" />
export default function GlassCard({ children, className = '', as: Tag = 'div', ...props }) {
  return (
    <Tag
      className={`bg-glass border border-glass-border rounded-glass shadow-glass dark:shadow-none ${className}`}
      {...props}
    >
      {children}
    </Tag>
  )
}
