import { useTheme } from "next-themes"
import { Toaster as Sonner } from "sonner"
import { useI18n } from '@/lib/i18n.jsx'

const Toaster = ({
  ...props
}) => {
  const { resolvedTheme } = useTheme()
  const { t } = useI18n()

  return (
    (<Sonner
      theme={resolvedTheme}
      containerAriaLabel={t('common.notifications')}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton:
            "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton:
            "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props} />)
  );
}

export { Toaster }
