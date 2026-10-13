import { Link } from 'react-router-dom';
import { MapPinOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusScreen } from '@/components/ui/status-screen';

export default function NotFound() {
  return (
    <StatusScreen
      icon={<MapPinOff className="size-7" />}
      title="This scene was cut"
      actions={
        <>
          <Button asChild><Link to="/join">Join a game</Link></Button>
          <Button asChild variant="secondary"><Link to="/">Go home</Link></Button>
        </>
      }
    >
      The page you opened doesn’t exist. Check the link, or start from the home page.
    </StatusScreen>
  );
}
