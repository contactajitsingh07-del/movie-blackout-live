import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold transition-[background,color,box-shadow,transform] duration-150 disabled:cursor-not-allowed disabled:opacity-45 active:translate-y-px select-none',
  {
    variants: {
      variant: {
        primary:
          'bg-cyan text-night shadow-[0_0_0_1px_rgb(63_216_242/0.4),0_10px_30px_-10px_rgb(63_216_242/0.7)] hover:bg-[#6be3f6]',
        violet:
          'bg-violet text-white shadow-[0_0_0_1px_rgb(139_108_255/0.5),0_10px_30px_-10px_rgb(139_108_255/0.7)] hover:bg-[#9d83ff]',
        secondary: 'bg-white/8 text-ink ring-1 ring-white/15 hover:bg-white/14',
        ghost: 'text-mist hover:text-ink hover:bg-white/6',
        danger: 'bg-wrong/15 text-wrong ring-1 ring-wrong/40 hover:bg-wrong/25',
        amber: 'bg-amber text-night hover:bg-[#ffc76e]',
      },
      size: {
        sm: 'h-9 px-3 text-sm rounded-lg',
        md: 'h-11 px-5 text-[15px] rounded-xl',
        lg: 'h-14 px-7 text-lg rounded-2xl',
        icon: 'h-10 w-10 rounded-xl',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean; loading?: boolean };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild, loading, disabled, children, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size }), className)}
        disabled={asChild ? undefined : disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {asChild ? (
          children
        ) : (
          <>
            {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {children}
          </>
        )}
      </Comp>
    );
  },
);
Button.displayName = 'Button';
