import ReactDOM from 'react-dom';
import classes from './Modal.module.css';

const Backdrop = (props) => <div className={classes.backdrop} onClick={props.onClose}></div>;

const ModalOverlay = ({ centerContent, children }) => (
    <div className={`${classes.modal} ${centerContent ? classes.modalCentered : ''}`}>
        <div className={`${classes.content} ${centerContent ? classes.contentCentered : ''}`}>{children}</div>
    </div>
);

const Modal = ({ onClose, onClick, centerContent = false, children }) => {
    const handleClose = onClose || onClick;

    return (
        <>
            {ReactDOM.createPortal(<Backdrop onClose={handleClose} />, document.getElementById('overlays'))}
            {ReactDOM.createPortal(
                <ModalOverlay centerContent={centerContent}>{children}</ModalOverlay>,
                document.getElementById('overlays')
            )}
        </>
    );
};

export default Modal;
