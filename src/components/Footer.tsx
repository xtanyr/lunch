import { useEffect, useState } from 'react';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { HeartIcon } from '@heroicons/react/24/solid';
import './Footer.css';

const march = [
  'March 7th.png',
  ...Array.from({ length: 19 }, (_, i) => `March 7th_${i + 1}.png`),
  'March_25.png',
  'March 7th_26.png',
  'March 7th_27.png',
  'March 7th_28.png',
];
// Vite collects local URLs at build time. Only the displayed sticker is fetched.
const pomPom = import.meta.glob<string>('../assets/pom-pom/*.{png,webp}', {
  eager: true, query: '?url', import: 'default',
});
const images = [...march.map(name => '/m7/' + name), ...Object.values(pomPom)];
const rotationDelay = 2 * 60 * 1000;

function FooterFlourish() {
  return (
    <svg className="footer-flourish" width="100" height="36" viewBox="0 0 100 36" fill="none" aria-hidden="true">
      <path d="M1 22c23 0 40-15 51-8 9 6-7 12-10 5-4-10 19-13 30-2" stroke="currentColor"
        strokeWidth="1.5" strokeDasharray="3 5" strokeLinecap="round" />
      <path d="M84 9q1 9 9 10-8 1-9 10-1-9-9-10 8-1 9-10M96 3q0 4 4 5-4 0-4 5-1-5-5-5 4-1 5-5" fill="currentColor" />
    </svg>
  );
}

export default function Footer() {
  const [index, setIndex] = useState(() => Math.floor(Math.random() * images.length));

  function shuffle() {
    const offset = 1 + Math.floor(Math.random() * (images.length - 1));
    setIndex(current => (current + offset) % images.length);
  }

  useEffect(() => {
    const timer = window.setTimeout(shuffle, rotationDelay);
    return () => window.clearTimeout(timer);
  }, [index]);

  return (
    <footer className="lunch-footer">
      <FooterFlourish />
      <button type="button" className="footer-picture" onClick={shuffle}
        aria-label="Сменить картинку" title="Сменить картинку">
        <img src={images[index]} width="76" height="76" loading="lazy" alt="" />
        <ArrowPathIcon aria-hidden="true" />
      </button>
      <div>
        <p>Приятного аппетита!</p>
        <small>С <HeartIcon aria-label="любовью" aria-hidden="false" role="img" /> от <b>xtany<span>.dev</span></b></small>
      </div>
      <FooterFlourish />
    </footer>
  );
}
