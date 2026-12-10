import { motion, useReducedMotion } from "framer-motion";

// Court geometry is the brand's graphic signature; it carries no product data.
export function CourtLineGraphic({ className = "" }: { className?: string }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={`court-line-graphic ${className}`}
      aria-hidden="true"
      initial={false}
      whileInView="visible"
      viewport={{ once: true, amount: 0.2 }}
    >
      <svg viewBox="0 0 320 520" fill="none" focusable="false">
        <motion.path
          d="M18 18H302V502H18V18ZM38 18V502M282 18V502M18 42H302M18 478H302M18 188H302M18 332H302M160 42V188M160 332V478M18 260H302"
          stroke="currentColor"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
          initial={reduced ? false : { pathLength: 0, opacity: 0 }}
          variants={{ visible: { pathLength: 1, opacity: 1 } }}
          transition={{ duration: reduced ? 0 : 1.6, ease: "easeInOut" }}
        />
      </svg>
    </motion.div>
  );
}
