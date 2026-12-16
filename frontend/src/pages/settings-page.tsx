import { FiArrowLeft, FiChevronRight, FiLock, FiUsers } from 'react-icons/fi';
import { Link } from 'react-router-dom';

import { UnitPicker, useDisplayUnit } from '@/components/finder-ui';
import { useProfileSubject } from '@/context/profile-subject-context';

export function SettingsPage() {
  const [unit, setUnit] = useDisplayUnit();
  const { selectedSubject } = useProfileSubject();
  return <main className="fit-width fit-page fit-account fit-narrow">
    <Link className="fit-back" to="/app/profile"><FiArrowLeft /> Account</Link>
    <h1 className="fit-title">Settings</h1>
    <section className="fit-panel">
      <div className="fit-row">
        <div>
          <h2>Measurement unit</h2>
          <p>For {selectedSubject?.label} on this device</p>
        </div>
        <UnitPicker unit={unit} onChange={setUnit} />
      </div>
      <Link className="fit-option" to="/app/profile#family"><FiUsers /> Manage family profiles <FiChevronRight /></Link>
      <Link className="fit-option" to="/app/change-password"><FiLock /> Change password <FiChevronRight /></Link>
      <details className="fit-feedback">
        <summary>How do I measure?</summary>
        <p>Choose a category in <Link className="fit-text" to="/app/measurements">My measurements</Link> and follow the illustrated guide.
          Use a flexible tape and keep it snug without pulling it tight.</p>
      </details>
    </section>
  </main>;
}
