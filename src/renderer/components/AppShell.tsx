import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

const appearanceOptions = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

function AppearanceIcon({
  name,
}: {
  name: 'system' | 'light' | 'dark' | 'chevron' | 'check';
}): JSX.Element {
  const common = {
    'aria-hidden': true as const,
    fill: 'none',
    stroke: 'currentColor',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeWidth: 2,
    viewBox: '0 0 24 24',
    focusable: false,
  };

  if (name === 'system')
    return (
      <svg {...common}>
        <rect x="3" y="4" width="18" height="13" rx="2" />
        <path d="M8 21h8M12 17v4" />
      </svg>
    );
  if (name === 'light')
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
      </svg>
    );
  if (name === 'dark')
    return (
      <svg {...common}>
        <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />
      </svg>
    );
  if (name === 'chevron')
    return (
      <svg {...common}>
        <path d="m6 9 6 6 6-6" />
      </svg>
    );
  return (
    <svg {...common}>
      <path d="m5 12 4 4L19 6" />
    </svg>
  );
}

export function AppShell({
  children,
  active,
  onNavigate,
  appearance,
  onAppearanceChange,
}: {
  children: ReactNode;
  active: 'customers' | 'settings' | 'invoice' | 'archive';
  onNavigate(page: 'customers' | 'settings' | 'invoice' | 'archive'): void;
  appearance: 'system' | 'light' | 'dark';
  onAppearanceChange(appearance: 'system' | 'light' | 'dark'): void;
}): JSX.Element {
  const [appearanceMenuOpen, setAppearanceMenuOpen] = useState(false);
  const appearanceControlRef = useRef<HTMLDivElement>(null);
  const appearanceTriggerRef = useRef<HTMLButtonElement>(null);
  const appearanceOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedAppearanceIndex = appearanceOptions.findIndex(
    (option) => option.value === appearance,
  );

  useEffect(() => {
    if (!appearanceMenuOpen) return;
    appearanceOptionRefs.current[selectedAppearanceIndex]?.focus();
  }, [appearanceMenuOpen, selectedAppearanceIndex]);

  useEffect(() => {
    if (!appearanceMenuOpen) return;
    function handlePointerDown(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !appearanceControlRef.current?.contains(event.target)
      )
        setAppearanceMenuOpen(false);
    }
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [appearanceMenuOpen]);

  function closeAppearanceMenu(restoreFocus = false) {
    setAppearanceMenuOpen(false);
    if (restoreFocus) appearanceTriggerRef.current?.focus();
  }

  function handleAppearanceOptionKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let nextIndex: number | undefined;
    if (event.key === 'ArrowDown')
      nextIndex = (index + 1) % appearanceOptions.length;
    if (event.key === 'ArrowUp')
      nextIndex =
        (index - 1 + appearanceOptions.length) % appearanceOptions.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = appearanceOptions.length - 1;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeAppearanceMenu(true);
      return;
    }
    if (nextIndex !== undefined) {
      event.preventDefault();
      appearanceOptionRefs.current[nextIndex]?.focus();
    }
  }

  return (
    <>
      <header className="app-header">
        <div className="app-header-inner">
          <div>
            <p className="eyebrow">INVOICING MADE SIMPLE</p>
            <h1>Invoice creator</h1>
          </div>
          <nav aria-label="Main navigation">
            <button
              type="button"
              className={
                active === 'archive' ? 'nav-button active' : 'nav-button'
              }
              aria-current={active === 'archive' ? 'page' : undefined}
              onClick={() => onNavigate('archive')}
            >
              Archive
            </button>
            <button
              type="button"
              className={
                active === 'invoice' ? 'nav-button active' : 'nav-button'
              }
              aria-current={active === 'invoice' ? 'page' : undefined}
              onClick={() => onNavigate('invoice')}
            >
              Invoice
            </button>
            <button
              type="button"
              className={
                active === 'customers' ? 'nav-button active' : 'nav-button'
              }
              aria-current={active === 'customers' ? 'page' : undefined}
              onClick={() => onNavigate('customers')}
            >
              Customers
            </button>
            <button
              type="button"
              className={
                active === 'settings' ? 'nav-button active' : 'nav-button'
              }
              aria-current={active === 'settings' ? 'page' : undefined}
              onClick={() => onNavigate('settings')}
            >
              Settings
            </button>
          </nav>
          <div
            className="header-appearance"
            ref={appearanceControlRef}
            onBlur={(event) => {
              if (
                !event.currentTarget.contains(
                  event.relatedTarget as Node | null,
                ) ||
                event.relatedTarget === appearanceTriggerRef.current
              )
                closeAppearanceMenu();
            }}
          >
            <button
              ref={appearanceTriggerRef}
              type="button"
              className="appearance-trigger"
              aria-label={`Appearance: ${appearanceOptions[selectedAppearanceIndex].label}`}
              aria-haspopup="menu"
              aria-expanded={appearanceMenuOpen}
              aria-controls={appearanceMenuOpen ? 'appearance-menu' : undefined}
              data-tooltip={`Appearance: ${appearanceOptions[selectedAppearanceIndex].label}`}
              onClick={() => setAppearanceMenuOpen((open) => !open)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  setAppearanceMenuOpen(true);
                }
              }}
            >
              <AppearanceIcon name={appearance} />
              <span className="appearance-caret" aria-hidden="true">
                <AppearanceIcon name="chevron" />
              </span>
            </button>
            {appearanceMenuOpen && (
              <div
                id="appearance-menu"
                className="appearance-menu"
                role="menu"
                aria-label="Appearance mode"
              >
                {appearanceOptions.map((option, index) => (
                  <button
                    key={option.value}
                    ref={(element) => {
                      appearanceOptionRefs.current[index] = element;
                    }}
                    type="button"
                    className="appearance-option"
                    role="menuitemradio"
                    aria-checked={appearance === option.value}
                    aria-label={option.label}
                    data-tooltip={option.label}
                    tabIndex={selectedAppearanceIndex === index ? 0 : -1}
                    onClick={() => {
                      onAppearanceChange(option.value);
                      closeAppearanceMenu(true);
                    }}
                    onKeyDown={(event) =>
                      handleAppearanceOptionKeyDown(event, index)
                    }
                  >
                    <AppearanceIcon name={option.value} />
                    {appearance === option.value && (
                      <span className="appearance-option-check">
                        <AppearanceIcon name="check" />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>
      <main>{children}</main>
    </>
  );
}
