export default function AuthTitle({ title, description, status = false }: {
  title: string;
  description?: string;
  status?: boolean;
}) {
  return (
    <div className="auth-form-heading" role={status ? 'status' : undefined}>
      <h1 className="auth-form-title">{title}</h1>
      {description && <p className="auth-form-message">{description}</p>}
    </div>
  );
}
