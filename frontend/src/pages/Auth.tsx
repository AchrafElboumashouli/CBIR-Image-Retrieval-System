import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Loader2,
  LockKeyhole,
  Mail,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { api, errorMessage } from "../services/api";

function AuthLayout({
  children,
  heading,
  subtitle,
  mode,
}: {
  children: React.ReactNode;
  heading: string;
  subtitle: string;
  mode: "login" | "register";
}) {
  return (
    <main className="auth-screen">
      <section className="auth-form-panel">
        <div className="auth-form-inner">
          <Link to="/login" className="auth-brand auth-brand-mobile" aria-label="Intelligent Photo Library home">
            <span className="auth-brand-mark"><Sparkles size={20} /></span>
            <span>Intelligent Photo Library</span>
          </Link>

          <div className="auth-form-heading">
            <span className="auth-eyebrow">{mode === "login" ? "WELCOME BACK" : "GET STARTED"}</span>
            <h1>{heading}</h1>
            <p>{subtitle}</p>
          </div>
          {children}
          <p className="auth-legal">By continuing, you agree to use the library responsibly and keep your account credentials secure.</p>
        </div>
      </section>

      <aside className="auth-showcase">
        <div className="auth-showcase-glow auth-showcase-glow-one" />
        <div className="auth-showcase-glow auth-showcase-glow-two" />
        <div className="auth-showcase-content">
          <Link to="/login" className="auth-brand" aria-label="Intelligent Photo Library">
            <span className="auth-brand-mark"><Sparkles size={20} /></span>
            <span>Intelligent Photo Library</span>
          </Link>

          <div className="auth-showcase-copy">
            <span className="auth-showcase-kicker">YOUR VISUAL WORLD, ORGANIZED</span>
            <h2>Find the image.<br /><span>Not the filename.</span></h2>
            <p>Explore your collection with intelligent, content-based image retrieval.</p>
          </div>

          <div className="auth-feature-list">
            <div className="auth-feature">
              <span className="auth-feature-icon"><ScanSearch size={19} /></span>
              <span><strong>Visual similarity search</strong><small>Discover images by what they look like.</small></span>
            </div>
            <div className="auth-feature">
              <span className="auth-feature-icon"><Layers size={19} /></span>
              <span><strong>Rich image descriptors</strong><small>Combine color and texture features.</small></span>
            </div>
            <div className="auth-feature">
              <span className="auth-feature-icon"><ShieldCheck size={19} /></span>
              <span><strong>Your collection stays yours</strong><small>Sign in to access your private workspace.</small></span>
            </div>
          </div>

          <div className="auth-visual-card" aria-hidden="true">
            <div className="auth-visual-top"><span /><span /><span /><small>IMAGE COLLECTION</small></div>
            <div className="auth-visual-grid">
              <div className="auth-visual-tile tile-landscape"><ImageIcon size={22} /></div>
              <div className="auth-visual-tile tile-abstract"><Sparkles size={20} /></div>
              <div className="auth-visual-tile tile-nature"><Layers size={20} /></div>
              <div className="auth-visual-tile tile-architecture"><ScanSearch size={20} /></div>
            </div>
            <div className="auth-visual-caption"><span>Similarity search</span><span className="auth-visual-status">READY</span></div>
          </div>
        </div>
        <div className="auth-showcase-footer"><span>CONTENT-BASED IMAGE RETRIEVAL</span><span>BUILT FOR DISCOVERY</span></div>
      </aside>
    </main>
  );
}

function Field({
  id,
  label,
  icon,
  ...inputProps
}: React.InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; icon: React.ReactNode }) {
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      <div className="auth-input-wrap">
        <span className="auth-input-icon" aria-hidden="true">{icon}</span>
        <input id={id} {...inputProps} />
      </div>
    </div>
  );
}

export function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(identifier.trim(), password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout mode="login" heading="Sign in to your account" subtitle="Welcome back. Enter your details to access your image library.">
      <form onSubmit={submit} className="auth-form" noValidate>
        <Field
          id="login-identifier"
          label="Email or username"
          icon={<Mail size={17} />}
          type="text"
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
          placeholder="you@example.com or username"
          autoComplete="username"
          required
        />
        <div className="auth-field">
          <label htmlFor="login-password">Password</label>
          <div className="auth-input-wrap">
            <span className="auth-input-icon" aria-hidden="true"><LockKeyhole size={17} /></span>
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
            />
            <button className="auth-password-toggle" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>
        <p className="auth-switch" style={{ textAlign: "right", marginTop: "-8px" }}><Link to="/forgot-password">Forgot password?</Link></p>
        {error && <div className="auth-alert" role="alert">{error}</div>}
        <button className="auth-submit" type="submit" disabled={busy || !identifier.trim() || !password}>
          {busy ? <><Loader2 size={17} className="auth-spin" /> Signing in...</> : <>Sign in <span aria-hidden="true">→</span></>}
        </button>
        <p className="auth-switch">Don't have an account? <Link to="/register">Create an account</Link></p>
      </form>
    </AuthLayout>
  );
}


export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage(null);
    setError(null);
    setBusy(true);
    try {
      const response = await api.post("/auth/forgot-password", { email: email.trim() });
      setMessage(response.data.message || "If an account exists for that email, a reset link has been sent.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout mode="login" heading="Forgot your password?" subtitle="Enter the email address linked to your account. We will email you a secure reset link.">
      <form onSubmit={submit} className="auth-form" noValidate>
        <Field id="forgot-email" label="Email address" icon={<Mail size={17} />} type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required />
        {error && <div className="auth-alert" role="alert">{error}</div>}
        {message && <div className="notice-success" role="status">{message}</div>}
        <button className="auth-submit" type="submit" disabled={busy || !email.trim()}>
          {busy ? <><Loader2 size={17} className="auth-spin" /> Sending...</> : <>Send reset link <span aria-hidden="true">→</span></>}
        </button>
        <p className="auth-switch"><Link to="/login">Back to sign in</Link></p>
      </form>
    </AuthLayout>
  );
}

export function ResetPassword() {
  const { token = "" } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const response = await api.post("/auth/reset-password", { token, password });
      setMessage(response.data.message || "Your password has been reset successfully.");
      window.setTimeout(() => navigate("/login", { replace: true }), 1800);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout mode="login" heading="Reset your password" subtitle="Choose a new password for your CBIR Image Gallery account.">
      <form onSubmit={submit} className="auth-form" noValidate>
        <div className="auth-field">
          <label htmlFor="reset-password">New password</label>
          <div className="auth-input-wrap">
            <span className="auth-input-icon" aria-hidden="true"><LockKeyhole size={17} /></span>
            <input id="reset-password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" autoComplete="new-password" required minLength={8} />
            <button className="auth-password-toggle" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>
        <Field id="reset-confirm-password" label="Confirm new password" icon={<ShieldCheck size={17} />} type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter the new password again" autoComplete="new-password" required />
        {error && <div className="auth-alert" role="alert">{error}</div>}
        {message && <div className="notice-success" role="status">{message} Redirecting to sign in...</div>}
        <button className="auth-submit" type="submit" disabled={busy || !password || !confirmPassword || !!message}>
          {busy ? <><Loader2 size={17} className="auth-spin" /> Resetting...</> : <>Reset password <span aria-hidden="true">→</span></>}
        </button>
        <p className="auth-switch"><Link to="/login">Back to sign in</Link></p>
      </form>
    </AuthLayout>
  );
}

export function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      await register(username.trim(), email.trim(), password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout mode="register" heading="Create your account" subtitle="Set up your account and start exploring your image collection.">
      <form onSubmit={submit} className="auth-form" noValidate>
        <Field id="register-username" label="Username" icon={<UserRound size={17} />} type="text" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Choose a username" autoComplete="username" required minLength={3} />
        <Field id="register-email" label="Email address" icon={<Mail size={17} />} type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required />
        <div className="auth-field">
          <label htmlFor="register-password">Password</label>
          <div className="auth-input-wrap">
            <span className="auth-input-icon" aria-hidden="true"><LockKeyhole size={17} /></span>
            <input id="register-password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" autoComplete="new-password" required minLength={8} />
            <button className="auth-password-toggle" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>
        <Field id="register-confirm-password" label="Confirm password" icon={<ShieldCheck size={17} />} type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter your password again" autoComplete="new-password" required />
        {error && <div className="auth-alert" role="alert">{error}</div>}
        <button className="auth-submit" type="submit" disabled={busy || !username.trim() || !email.trim() || !password || !confirmPassword}>
          {busy ? <><Loader2 size={17} className="auth-spin" /> Creating account...</> : <>Create account <span aria-hidden="true">→</span></>}
        </button>
        <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>
      </form>
    </AuthLayout>
  );
}
