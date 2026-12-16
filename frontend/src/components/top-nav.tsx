import { useEffect, useRef, useState } from 'react';
import { FiCheck, FiChevronDown, FiSearch, FiUser, FiUsers } from 'react-icons/fi';
import { PiRuler } from 'react-icons/pi';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { useProfileSubject } from '@/context/profile-subject-context';

const links = [
  { to: '/app/home', label: 'Find my size', icon: FiSearch, paths: ['home', 'explore'] },
  { to: '/app/measurements', label: 'My measurements', icon: PiRuler, paths: ['measurements', 'add-preference'] },
  { to: '/app/profile', label: 'Account', icon: FiUser, paths: ['profile', 'settings', 'change-password'] },
];

export function Avatar({ name, photo }: { name: string; photo?: string | null }) {
  return <span className="fit-avatar" aria-hidden="true">
    {photo ? <img src={photo} alt="" /> : name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}
  </span>;
}

export function TopNav() {
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  const { selectedSubject, subjectOptions, setSelectedSubjectKey } = useProfileSubject();
  const [open, setOpen] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => { setOpen(false); }, [key]);
  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (!picker.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const name = selectedSubject?.label ?? 'My profile';
  return <header className="fit-header">
    <div className="fit-width fit-bar">
      <Link className="fit-logo" to="/app/home">MatchMy<em>Size</em></Link>
      <nav className="fit-nav" aria-label="Customer">
        {links.map(({ to, label, icon: Icon, paths }) =>
          <Link key={to} to={to} aria-current={paths.includes(pathname.split('/')[2]) ? 'page' : undefined}>
            <Icon aria-hidden="true" />{label}
          </Link>)}
      </nav>
      <div className="fit-switcher" ref={picker}>
        <button className="fit-person" ref={trigger} onClick={() => setOpen(!open)}
          aria-label={`Shopping for ${name}. Switch profile`} aria-expanded={open}>
          <Avatar name={name} photo={selectedSubject?.profile?.photoURL} />
          <span><small>Shopping for</small><strong>{name.split(' ')[0]}</strong></span>
          <FiChevronDown />
        </button>
        {open && <div className="fit-people">
          <p className="fit-kicker">Shopping for</p>
          {subjectOptions.map(person =>
            <button key={person.key} aria-pressed={person.key === selectedSubject?.key} onClick={() => {
              setOpen(false);
              if (person.key !== selectedSubject?.key) {
                setSelectedSubjectKey(person.key);
                navigate(['/app/measurements', '/app/add-preference'].includes(pathname) ? '/app/measurements' : '/app/home');
              }
              trigger.current?.focus();
            }}>
              <Avatar name={person.label} photo={person.profile?.photoURL} />
              <span>{person.label}<small>{person.subtitle}</small></span>
              {person.key === selectedSubject?.key && <FiCheck />}
            </button>)}
          <Link to="/app/profile#family"><FiUsers /> Manage family profiles</Link>
        </div>}
      </div>
    </div>
  </header>;
}
