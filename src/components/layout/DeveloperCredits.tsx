import Image from "next/image";

export function DeveloperCredits() {
  return (
    <a
      href="https://www.dromornarh.com/"
      target="_blank"
      rel="noopener noreferrer"
      className="mt-8 flex flex-col items-center gap-1.5 text-center transition-opacity duration-200 hover:opacity-90"
    >
      <Image
        src="/images/dhronetechlogo.jpg"
        alt="DhroneTech Solutions"
        width={120}
        height={36}
        className="h-9 w-auto"
      />
      <span className="text-xs tracking-wider text-neutral-light/60 transition-colors duration-200 hover:text-neutral-light">
        Developed by Dromor Narh for DhroneTech Solutions
      </span>
    </a>
  );
}

export default DeveloperCredits;
