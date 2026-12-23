import { Link } from 'react-router-dom';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import { CITIES } from '../constants';
import { useTheme } from '../theme/ThemeContext';
import ThemeSelector from './ThemeSelector';
import './CitySelector.css';

const cities = CITIES.filter(city => ['omsk', 'spb', 'samara'].includes(city.id));

function Skyline({ city }: { city: string }) {
  return (
    <svg className="city-art" viewBox="0 0 320 188" fill="none" aria-hidden="true">
      <circle cx={city === 'samara' ? 93 : 228} cy="71" r="37" fill="var(--sun)" />
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M37 59h54m-45-6h24m170 50h53m-40-6h26M109 38q6-5 12 1 4-7 11-5M60 86q5-4 9 1 3-5 8-4" />
        <path fill="var(--shadow)" stroke="none" d="M0 164v-32h25v-14h14v10h12v-19h24v20h39v-25h20v19h61v10h24v-14h25v6h18v-14h23v21h35v32z" />
        {city === 'omsk' && <>
          <path fill="var(--paper)" d="M64 158v-48l29-21h133l30 21v48z" />
          <path fill="var(--shadow)" d="M58 111l34-25h136l34 25z" />
          <path fill="var(--paper)" d="M115 157V89l45-37 45 37v68M103 91l57-46 57 46z" />
          <path d="M126 84l34-27 34 27zM141 157v-31a19 19 0 0 1 38 0v31M112 99h96M64 119h51m90 0h51M60 158h200" />
          <circle cx="160" cy="74" r="6" fill="var(--sun)" />
          {[75, 96, 123, 187, 215, 236].map(x => <path key={x} fill="var(--shadow)" d={`M${x} 149v-18a5 5 0 0 1 10 0v18z`} />)}
          <path d="M160 45V31m0 1 14 4-14 3M131 157v-46m58 46v-46" />
        </>}
        {city === 'samara' && <>
          <path fill="var(--paper)" d="M68 134h174l-10 15H84z" />
          <path fill="var(--paper)" d="M146 133q57-30 80-93-3 54 28 93z" />
          <path fill="var(--shadow)" d="M147 133q42-18 77-76-20 54-4 76z" />
          <path d="M208 93q-13 25-43 40m44-33q-8 22-25 33m24-22-8 22M74 134V99m-12 0h25m-21 0 4-5h10l4 5m-17 1 6 12 10-12M47 148h225" />
          <path d="M0 158h77m17 0h54m28 0h144M51 166h75m12 0h69m32 0h51m-198 8h64m14 0h58" />
        </>}
        {city === 'spb' && <>
          <path fill="var(--paper)" d="M75 132V92l10-7V68l6-14 6 14v17l10 7v40M91 54V33m-8 44h16M70 95h42" />
          <path fill="var(--shadow)" d="M54 144v-29h63v29M199 143v-37h60v37" />
          <path d="M208 109v-9h42v9m-35-9q14-26 28 0m-14-14v-9" />
          {[66,78,90,102,211,223,235,247].map(x => <path key={x} d={`M${x} 122v9`} />)}
          <path fill="var(--paper)" d="M0 139h94l52-71 6 4-49 74H0m320-7h-94l-52-71-6 4 49 74h103" />
          <path d="M93 132l47-65m-40 68-7-5m18-10-7-5m18-10-7-5m18-10-7-5m18-10-7-5m90 62-47-65m40 68 7-5m-18-10 7-5m-18-10 7-5m-18-10 7-5m-18-10 7-5" />
          <path fill="var(--paper)" d="M81 158v-14h28v14m102 0v-14h28v14M24 158q21-24 42 0m189 0q21-24 42 0" />
          <path d="M128 145h65l-10 7h-44zM138 145v-8h36v8m-23-8v-6h10v6" />
        </>}
        {city !== 'samara' && <path d="M0 158h320M91 166h63m18 0h57M121 173h74" />}
        {[39,279].map(x => <g key={x} transform={`translate(${x} ${city === 'samara' ? 148 : 158})`}>
          <path fill="var(--shadow)" d="M0-12c-29 1-10-47 0-47s29 48 0 47z" />
          <path d="M0 0v-37m0 14-7-8m7 4 6-7" />
        </g>)}
      </g>
    </svg>
  );
}

export default function CitySelector() {
  const { palette } = useTheme();
  return <div className="ordering city-home" data-theme={palette.id}>
    <header className="city-top">
      <div className="city-brand">
        <svg width="37" height="37" viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <rect width="40" height="40" rx="12" fill="var(--action)" />
          <path d="M8 21h24c-1 6-6 10-12 10S9 27 8 21ZM15 17c3-4-3-4 0-8m5 8c3-4-3-4 0-8m5 8c3-4-3-4 0-8" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
        Обеды
      </div>
      <ThemeSelector />
    </header>
    <main>
      <h1>Выберите город</h1>
      <nav aria-label="Города">
        {cities.map(city => <Link key={city.id} className={'city-link ' + city.id} to={'/' + city.id}>
          <Skyline city={city.id} />
          <span>{city.label}<ArrowRightIcon aria-hidden="true" /></span>
        </Link>)}
      </nav>
    </main>
  </div>;
}
