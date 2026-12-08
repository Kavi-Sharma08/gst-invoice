/**
 * Shared Clerk appearance configuration.
 * Configured for BillGST's light design tokens across SignIn, SignUp, and UserButton.
 */
export const clerkAppearance = {
  variables: {
    colorPrimary: '#4F46E5',
    colorBackground: '#FFFFFF',
    colorText: '#101828',
    colorTextSecondary: '#475467',
    colorInputBackground: '#FFFFFF',
    colorInputText: '#101828',
    colorNeutral: '#101828',
    borderRadius: '0.5rem',
  },
  elements: {
    card: 'shadow-[0_10px_25px_-5px_rgba(16,24,40,0.1)] border border-[#E4E7EC] bg-[#FFFFFF]',
    socialButtonsBlockButton: {
      color: '#101828',
      borderColor: '#D0D5DD',
      backgroundColor: '#FFFFFF',
    },
    socialButtonsBlockButtonText: {
      color: '#101828',
      fontWeight: 500,
    },
    userButtonPopoverCard: 'shadow-[0_10px_25px_-5px_rgba(16,24,40,0.1)] border border-[#E4E7EC] bg-[#FFFFFF]',
  },
};

export default clerkAppearance;
