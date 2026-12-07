import { useColorMode } from '@docusaurus/theme-common';

export const OrionLogo = (props: { className?: string }) => {
  const { colorMode } = useColorMode();
  
  const logoSrc = colorMode === 'dark' 
    ? 'img/orion-logo-white.png' 
    : 'img/orion-logo-black.png';
  
  const logoAlt = 'orion logo';

  return (
    <img
      src={logoSrc}
      alt={logoAlt}
      className={props.className}
      style={{ height: 'auto', maxWidth: '100%' }}
    />
  );
};
