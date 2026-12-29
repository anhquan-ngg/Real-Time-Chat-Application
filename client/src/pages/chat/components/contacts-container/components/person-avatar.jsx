import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn, getColor } from "@/lib/utils";
import { HOST } from "@/utils/constants";

// The person prop uses the existing chat API user model, without a separate runtime validator.
// eslint-disable-next-line react/prop-types
export default function PersonAvatar({ person, className }) {
    // eslint-disable-next-line react/prop-types
    const { firstName, lastName, email, image, color } = person;
    const initials = [firstName, lastName]
        .filter(Boolean)
        .map((name) => Array.from(name)[0])
        .join("") || Array.from(email || "?")[0];

    return (
        <Avatar aria-hidden="true" className={cn("shrink-0 rounded-full", className)}>
            {image && (
                <AvatarImage src={`${HOST}/${image}`} alt="" className="object-cover" />
            )}
            <AvatarFallback className={cn(getColor(color), 'text-xs font-semibold uppercase text-foreground')}>
                {initials}
            </AvatarFallback>
        </Avatar>
    );
}
